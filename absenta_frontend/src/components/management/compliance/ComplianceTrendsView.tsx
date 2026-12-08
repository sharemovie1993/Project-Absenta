import React, { useMemo } from 'react';
import { Card } from '@/components/ui';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  PieChart,
  Pie,
  CartesianGrid,
  LabelList,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Radio,
  Smartphone,
  TrendingUp,
} from 'lucide-react';
import type {
  ComplianceStats,
  StudentComplianceItem,
  TeacherComplianceItem,
} from './complianceHelpers';

interface ComplianceTrendsViewProps {
  stats: ComplianceStats;
  teachers?: TeacherComplianceItem[];
  students?: StudentComplianceItem[];
}

const PIE_COLORS = ['#10b981', '#f59e0b', '#ef4444'];

const CHANNEL_COLORS = [
  '#6366f1',
  '#10b981',
  '#0ea5e9',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
];

export const ComplianceTrendsView: React.FC<ComplianceTrendsViewProps> = React.memo(
  ({ stats, teachers = [], students = [] }) => {
    // 1. Data Bar Chart Multi-Kanal (warna semantik + jumlah orang)
    const barData = useMemo(() => {
      const totalGuru = Math.max(1, stats.totalGuru || teachers.length);
      const totalSiswa = Math.max(1, stats.totalSiswa || students.length);
      const isRfidUsed =
        (stats.teacherRfidPct ?? 0) > 0 || (stats.studentRfidPct ?? 0) > 0;

      const items: Array<{
        name: string;
        adopsi: number;
        color: string;
        detail: string;
      }> = [
        {
          name: 'WA Guru',
          adopsi: stats.teacherWaPct ?? 0,
          color: '#10b981',
          detail: `${Math.round(((stats.teacherWaPct ?? 0) * totalGuru) / 100)} / ${stats.totalGuru} Guru`,
        },
        {
          name: 'Sentuh <7h',
          adopsi: stats.teacherActiveTouch7dPct ?? stats.teacherLoginPct ?? 0,
          color: '#14b8a6',
          detail: `Aktif menyentuh platform <7 hari`,
        },
        {
          name: 'Login Guru',
          adopsi: stats.teacherLoginPct ?? 0,
          color: '#6366f1',
          detail: `${Math.round(((stats.teacherLoginPct ?? 0) * totalGuru) / 100)} / ${stats.totalGuru} Guru`,
        },
        {
          name: 'App HP Guru',
          adopsi: stats.teacherAppInstalledPct ?? 0,
          color: '#8b5cf6',
          detail: `${Math.round(((stats.teacherAppInstalledPct ?? 0) * totalGuru) / 100)} / ${stats.totalGuru} Guru`,
        },
        {
          name: 'WA Bot Guru',
          adopsi: stats.teacherWaBotConnectedPct ?? 0,
          color: '#06b6d4',
          detail: `${Math.round(((stats.teacherWaBotConnectedPct ?? 0) * totalGuru) / 100)} / ${stats.totalGuru} Guru`,
        },
        {
          name: 'WA Wali',
          adopsi: stats.studentWaPct ?? 0,
          color: '#0ea5e9',
          detail: `${Math.round(((stats.studentWaPct ?? 0) * totalSiswa) / 100)} / ${stats.totalSiswa} Siswa`,
        },
        {
          name: 'Login Siswa',
          adopsi: stats.studentLoginPct ?? 0,
          color: '#3b82f6',
          detail: `${Math.round(((stats.studentLoginPct ?? 0) * totalSiswa) / 100)} / ${stats.totalSiswa} Siswa`,
        },
      ];

      if (isRfidUsed) {
        items.push(
          {
            name: 'RFID Guru',
            adopsi: stats.teacherRfidPct ?? 0,
            color: '#f59e0b',
            detail: `${Math.round(((stats.teacherRfidPct ?? 0) * totalGuru) / 100)} / ${stats.totalGuru} Guru`,
          },
          {
            name: 'RFID Siswa',
            adopsi: stats.studentRfidPct ?? 0,
            color: '#f97316',
            detail: `${Math.round(((stats.studentRfidPct ?? 0) * totalSiswa) / 100)} / ${stats.totalSiswa} Siswa`,
          }
        );
      }
      return items;
    }, [stats, teachers.length, students.length]);

    // 2. Segmentasi Keaktifan Sentuhan Guru 360° & Distribusi Kanal Terakhir
    const teacherTouchInsights = useMemo(() => {
      const total = teachers.length || stats.totalGuru || 0;
      let active3d = 0;
      let warm4to6 = 0;
      let stale7plus = 0;
      let neverTouched = 0;
      let totalScore = 0;
      let kbmActiveCount = 0;
      const channelCounts = new Map<string, number>();

      for (const t of teachers) {
        totalScore += t.complianceScore || 0;
        if ((t.kbmSessions7d ?? 0) > 0) kbmActiveCount++;

        const seg = t.touchSegment;
        if (seg === 'ACTIVE') active3d++;
        else if (seg === 'WARM') warm4to6++;
        else if (seg === 'STALE') stale7plus++;
        else if (seg === 'NEVER') neverTouched++;
        else if (t.lastLogin) active3d++;
        else neverTouched++;

        if (t.lastTouchChannelLabel) {
          channelCounts.set(
            t.lastTouchChannelLabel,
            (channelCounts.get(t.lastTouchChannelLabel) || 0) + 1
          );
        }
      }

      const channelBreakdown = Array.from(channelCounts.entries())
        ?.map(([channel, count]) => ({
          channel,
          count,
          pct: total > 0 ? Math.round((count / total) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

      const avgScore = teachers.length > 0 ? Math.round(totalScore / teachers.length) : 0;

      return {
        total,
        active3d,
        warm4to6,
        stale7plus: stale7plus || stats.teacherStale7dCount || 0,
        neverTouched: neverTouched || stats.teacherNeverTouchedCount || 0,
        avgScore,
        kbmActiveCount,
        channelBreakdown,
      };
    }, [teachers, stats]);

    // 3. Rata-rata skor siswa & peringkat kesiapan per kelas (Top 6 & Perlu Pendampingan 6)
    const studentClassInsights = useMemo(() => {
      if (students.length === 0) {
        return { avgScore: 0, topClasses: [], needAttentionClasses: [] };
      }
      let totalScore = 0;
      const byClass = new Map<
        string,
        { kelas: string; total: number; scoreSum: number; waCount: number; loginCount: number }
      >();

      for (const s of students) {
        totalScore += s.complianceScore || 0;
        const kls = s.kelas || 'Tanpa Kelas';
        const prev = byClass.get(kls) || {
          kelas: kls,
          total: 0,
          scoreSum: 0,
          waCount: 0,
          loginCount: 0,
        };
        prev.total += 1;
        prev.scoreSum += s.complianceScore || 0;
        if (s.noWaOrtu) prev.waCount += 1;
        if (s.lastLogin) prev.loginCount += 1;
        byClass.set(kls, prev);
      }

      const rows = Array.from(byClass.values())
        .filter((r) => r.total >= 3)
        ?.map((r) => ({
          kelas: r.kelas,
          total: r.total,
          avgScore: Math.round(r.scoreSum / r.total),
          waPct: Math.round((r.waCount / r.total) * 100),
          loginPct: Math.round((r.loginCount / r.total) * 100),
        }));

      const topClasses = [...rows].sort((a, b) => b.avgScore - a.avgScore).slice(0, 6);
      const needAttentionClasses = [...rows].sort((a, b) => a.avgScore - b.avgScore).slice(0, 6);

      return {
        avgScore: Math.round(totalScore / students.length),
        topClasses,
        needAttentionClasses,
      };
    }, [students]);

    const guruPieData = [
      { name: 'Lengkap (≥80%)', value: stats.guruActiveCount || 0 },
      { name: 'Sebagian (50-79%)', value: stats.guruPassiveCount || 0 },
      { name: 'Belum Lengkap (<50%)', value: stats.guruDormantCount || 0 },
    ];

    const siswaPieData = [
      { name: 'Lengkap (≥80%)', value: stats.siswaActiveCount || 0 },
      { name: 'Sebagian (50-79%)', value: stats.siswaPassiveCount || 0 },
      { name: 'Belum Lengkap (<50%)', value: stats.siswaDormantCount || 0 },
    ];

    const guruCompletePct =
      stats.totalGuru > 0 ? Math.round(((stats.guruActiveCount || 0) / stats.totalGuru) * 100) : 0;
    const siswaCompletePct =
      stats.totalSiswa > 0 ? Math.round(((stats.siswaActiveCount || 0) / stats.totalSiswa) * 100) : 0;

    const segments = [
      {
        label: 'Aktif Menyentuh (≤ 3 Hari)',
        count: teacherTouchInsights.active3d,
        color: 'bg-emerald-500',
        badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      },
      {
        label: 'Hangat (4 – 6 Hari)',
        count: teacherTouchInsights.warm4to6,
        color: 'bg-sky-500',
        badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
      },
      {
        label: 'Pasif (≥ 7 Hari Tidak Menyentuh)',
        count: teacherTouchInsights.stale7plus,
        color: 'bg-amber-500',
        badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
      },
      {
        label: 'Belum Pernah Menyentuh Platform',
        count: teacherTouchInsights.neverTouched,
        color: 'bg-rose-500',
        badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
      },
    ];

    return (
      <div className="space-y-5 w-full min-w-0 max-w-full">
        {/* 1. Ringkasan Eksekutif Adopsi 360° (4 Tinted KPI Tiles) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/60 dark:from-emerald-950/40 dark:to-teal-950/20 border border-emerald-200/70 dark:border-emerald-800/60">
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
              <span className="text-[10px] font-extrabold uppercase tracking-wider">Guru Aktif ≤3 Hari</span>
              <Activity size={14} />
            </div>
            <p className="text-xl sm:text-2xl font-black text-emerald-800 dark:text-emerald-200 mt-1">
              {teacherTouchInsights.active3d}
              <span className="text-xs font-bold text-emerald-600/80 dark:text-emerald-400 ml-1">
                / {teacherTouchInsights.total}
              </span>
            </p>
            <p className="text-[10.5px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
              {teacherTouchInsights.kbmActiveCount} guru aktif isi KBM 7 hari terakhir
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-rose-50 to-amber-50/60 dark:from-rose-950/40 dark:to-amber-950/20 border border-rose-200/70 dark:border-rose-800/60">
            <div className="flex items-center justify-between text-rose-700 dark:text-rose-300">
              <span className="text-[10px] font-extrabold uppercase tracking-wider">Perlu Sapaan Bot</span>
              <AlertTriangle size={14} />
            </div>
            <p className="text-xl sm:text-2xl font-black text-rose-800 dark:text-rose-200 mt-1">
              {teacherTouchInsights.stale7plus + teacherTouchInsights.neverTouched}
              <span className="text-xs font-bold text-rose-600/80 dark:text-rose-400 ml-1">Guru</span>
            </p>
            <p className="text-[10.5px] text-rose-700/80 dark:text-rose-300/80 mt-0.5">
              {teacherTouchInsights.stale7plus} pasif ≥7h • {teacherTouchInsights.neverTouched} belum pernah
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50/60 dark:from-indigo-950/40 dark:to-violet-950/20 border border-indigo-200/70 dark:border-indigo-800/60">
            <div className="flex items-center justify-between text-indigo-700 dark:text-indigo-300">
              <span className="text-[10px] font-extrabold uppercase tracking-wider">Adopsi Mobile &amp; Bot</span>
              <Smartphone size={14} />
            </div>
            <p className="text-xl sm:text-2xl font-black text-indigo-800 dark:text-indigo-200 mt-1">
              {stats.teacherAppInstalledPct ?? 0}%
              <span className="text-xs font-bold text-indigo-600/80 dark:text-indigo-400 ml-1">App HP</span>
            </p>
            <p className="text-[10.5px] text-indigo-700/80 dark:text-indigo-300/80 mt-0.5">
              WA Bot Guru Terhubung: {stats.teacherWaBotConnectedPct ?? 0}%
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-50 to-blue-50/60 dark:from-sky-950/40 dark:to-blue-950/20 border border-sky-200/70 dark:border-sky-800/60">
            <div className="flex items-center justify-between text-sky-700 dark:text-sky-300">
              <span className="text-[10px] font-extrabold uppercase tracking-wider">Rata-Rata Skor 360°</span>
              <TrendingUp size={14} />
            </div>
            <p className="text-xl sm:text-2xl font-black text-sky-800 dark:text-sky-200 mt-1">
              {teacherTouchInsights.avgScore}%
              <span className="text-xs font-bold text-sky-600/80 dark:text-sky-400 ml-1">Guru</span>
            </p>
            <p className="text-[10.5px] text-sky-700/80 dark:text-sky-300/80 mt-0.5">
              Rata-rata Siswa: {studentClassInsights.avgScore}% ({stats.totalSiswa} siswa)
            </p>
          </div>
        </div>

        {/* 2. Bar Chart Multi-Kanal Kesiapan Digital Sekolah (Diperkaya dengan Warna Semantik & Label Angka) */}
        <Card className="p-4 sm:p-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3 sm:space-y-4 w-full min-w-0 max-w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
                <Radio size={14} className="text-indigo-500" />
                <span>Tingkat Adopsi &amp; Kesiapan Digital Multi-Kanal Sekolah</span>
              </h3>
              <p className="text-[10.5px] sm:text-[11px] text-slate-400 mt-0.5">
                Perbandingan adopsi WhatsApp, sentuhan aktif &lt;7 hari, login portal, aplikasi mobile, dan WA Bot pada Guru &amp; Siswa.
              </p>
            </div>
            {(stats.teacherRfidPct ?? 0) === 0 && (stats.studentRfidPct ?? 0) === 0 && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                Mode Non-RFID Aktif (RFID tidak membebani skor)
              </span>
            )}
          </div>
          <div className="h-64 sm:h-72">
            <ResponsiveContainer minWidth={0} width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 22, right: 12, left: -20, bottom: 26 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#e2e8f0"
                  className="dark:stroke-slate-800"
                />
                <XAxis
                  dataKey="name"
                  stroke="#94a3b8"
                  fontSize={10}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                />
                <YAxis stroke="#94a3b8" fontSize={10} domain={[0, 100]} unit="%" />
                <Tooltip
                  formatter={(v: number, _name: string, item: { payload?: { detail?: string } }) => [
                    `${v}% (${item?.payload?.detail || ''})`,
                    'Tingkat Adopsi',
                  ]}
                />
                <Bar dataKey="adopsi" radius={[8, 8, 0, 0]} maxBarSize={42}>
                  {barData?.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                  <LabelList
                    dataKey="adopsi"
                    position="top"
                    formatter={(val: number) => `${val}%`}
                    style={{ fontSize: 10, fontWeight: 700, fill: '#475569' }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 3. Segmentasi Sentuhan Guru 360° & Kanal Favorit Guru */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 w-full min-w-0 max-w-full">
          <Card className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3.5">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                Segmentasi Keaktifan Sentuhan Guru 360°
              </h3>
              <p className="text-[10.5px] text-slate-400 mt-0.5">
                Berdasarkan jejak terbaru lintas Web, App Mobile, Presensi/Jurnal KBM, Input Nilai &amp; WA Bot.
              </p>
            </div>
            <div className="space-y-3">
              {segments?.map((seg) => {
                const pct =
                  teacherTouchInsights.total > 0
                    ? Math.round((seg.count / teacherTouchInsights.total) * 100)
                    : 0;
                return (
                  <div key={seg.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {seg.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${seg.badge}`}
                      >
                        {seg.count} Guru ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${seg.color}`}
                        style={{ width: `${Math.max(pct, seg.count > 0 ? 3 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3.5">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                Kanal Sentuhan Terakhir Guru
              </h3>
              <p className="text-[10.5px] text-slate-400 mt-0.5">
                Kanal yang paling sering menjadi titik interaksi terakhir guru dengan platform Absenta.
              </p>
            </div>
            {teacherTouchInsights.channelBreakdown.length > 0 ? (
              <div className="h-52">
                <ResponsiveContainer minWidth={0} width="100%" height="100%">
                  <BarChart
                    data={teacherTouchInsights.channelBreakdown}
                    layout="vertical"
                    margin={{ top: 4, right: 32, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke="#e2e8f0"
                      className="dark:stroke-slate-800"
                    />
                    <XAxis type="number" stroke="#94a3b8" fontSize={10} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="channel"
                      stroke="#64748b"
                      fontSize={10}
                      width={115}
                    />
                    <Tooltip
                      formatter={(v: number, _n: string, item: { payload?: { pct?: number } }) => [
                        `${v} Guru (${item?.payload?.pct ?? 0}%)`,
                        'Jumlah',
                      ]}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={22}>
                      {teacherTouchInsights.channelBreakdown?.map((_entry, idx) => (
                        <Cell
                          key={idx}
                          fill={CHANNEL_COLORS[idx % CHANNEL_COLORS.length]}
                        />
                      ))}
                      <LabelList
                        dataKey="count"
                        position="right"
                        formatter={(val: number) => `${val}`}
                        style={{ fontSize: 10, fontWeight: 700, fill: '#475569' }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-44 flex items-center justify-center text-xs text-slate-400">
                Belum ada jejak interaksi kanal guru yang tercatat.
              </div>
            )}
          </Card>
        </div>

        {/* 4. 2 Donut Charts Distribusi Kelengkapan Guru & Siswa */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 w-full min-w-0 max-w-full">
          <Card className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                Distribusi Kelengkapan Guru ({stats.totalGuru} Orang)
              </h3>
              <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">
                {guruCompletePct}% Lengkap
              </span>
            </div>
            <div className="h-44 sm:h-52 relative flex items-center justify-center">
              <ResponsiveContainer minWidth={0} width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={guruPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {PIE_COLORS?.map((color, i) => (
                      <Cell key={i} fill={color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => [`${v} Guru`, 'Jumlah']} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-lg font-black text-slate-800 dark:text-white">
                  {guruCompletePct}%
                </span>
                <span className="text-[9px] font-bold uppercase text-slate-400">Patuh ≥80</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-center">
              <div className="p-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
                <span className="text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 block truncate">
                  Lengkap ≥80%
                </span>
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  {stats.guruActiveCount || 0}
                </span>
              </div>
              <div className="p-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30">
                <span className="text-[9.5px] font-bold text-amber-700 dark:text-amber-300 block truncate">
                  Sebagian 50-79%
                </span>
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  {stats.guruPassiveCount || 0}
                </span>
              </div>
              <div className="p-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30">
                <span className="text-[9.5px] font-bold text-rose-700 dark:text-rose-300 block truncate">
                  Belum &lt;50%
                </span>
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  {stats.guruDormantCount || 0}
                </span>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                Distribusi Kelengkapan Siswa ({stats.totalSiswa} Orang)
              </h3>
              <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">
                {siswaCompletePct}% Lengkap
              </span>
            </div>
            <div className="h-44 sm:h-52 relative flex items-center justify-center">
              <ResponsiveContainer minWidth={0} width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={siswaPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {PIE_COLORS?.map((color, i) => (
                      <Cell key={i} fill={color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => [`${v} Siswa`, 'Jumlah']} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-lg font-black text-slate-800 dark:text-white">
                  {siswaCompletePct}%
                </span>
                <span className="text-[9px] font-bold uppercase text-slate-400">Patuh ≥80</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-center">
              <div className="p-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
                <span className="text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 block truncate">
                  Lengkap ≥80%
                </span>
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  {stats.siswaActiveCount || 0}
                </span>
              </div>
              <div className="p-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30">
                <span className="text-[9.5px] font-bold text-amber-700 dark:text-amber-300 block truncate">
                  Sebagian 50-79%
                </span>
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  {stats.siswaPassiveCount || 0}
                </span>
              </div>
              <div className="p-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30">
                <span className="text-[9.5px] font-bold text-rose-700 dark:text-rose-300 block truncate">
                  Belum &lt;50%
                </span>
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  {stats.siswaDormantCount || 0}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {/* 5. Peringkat Kesiapan Digital per Kelas (Top 6 Paling Siap vs 6 Perlu Pendampingan) */}
        {studentClassInsights.topClasses.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 w-full min-w-0 max-w-full">
            <Card className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
                <Award size={14} className="text-emerald-500" />
                <span>Top 6 Rombel Paling Siap Digital</span>
              </h3>
              <div className="space-y-2">
                {studentClassInsights.topClasses?.map((row, idx) => (
                  <div
                    key={row.kelas}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {row.kelas}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {row.total} siswa • WA Wali {row.waPct}% • Login {row.loginPct}%
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200 shrink-0">
                      {row.avgScore}%
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-amber-500" />
                <span>6 Rombel Prioritas Pendampingan Digital</span>
              </h3>
              <div className="space-y-2">
                {studentClassInsights.needAttentionClasses?.map((row, idx) => (
                  <div
                    key={row.kelas}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-amber-500 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {row.kelas}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {row.total} siswa • WA Wali {row.waPct}% • Login {row.loginPct}%
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-black bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200 shrink-0">
                      {row.avgScore}%
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    );
  }
);

ComplianceTrendsView.displayName = 'ComplianceTrendsView';
