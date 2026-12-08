import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Sparkles, CheckCircle2, Users, BookOpenCheck, TrendingUp, Award } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  publicPortalApi,
  type PublicSchoolProfile,
  type PublicKaihStats,
} from '../../../../api/public-portal.api';
import {
  PublicProgramPageShell,
  ProgramKpiCard,
  ProgramChartCard,
} from './PublicProgramPageShell';

const HABIT_COLORS = ['#10b981', '#6366f1', '#0ea5e9', '#f59e0b', '#8b5cf6', '#14b8a6', '#ec4899'];

export const PublicKaihPage: React.FC = () => {
  const { tenantSlug = 'smkn1pld' } = useParams<{ tenantSlug: string }>();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PublicSchoolProfile | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [stats, setStats] = useState<PublicKaihStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      publicPortalApi.getProfile(tenantSlug).catch(() => ({ success: false, data: null })),
      publicPortalApi.getInsightKaih(tenantSlug).catch(() => ({ success: false, data: null })),
    ])
      .then(([pRes, kRes]) => {
        if (cancelled) return;
        if (pRes.success && pRes.data) {
          setProfile(pRes.data);
          document.title = `Program KAIH - ${pRes.data.nama}`;
        }
        if (kRes.success && kRes.data) {
          setEnabled(kRes.data.enabled);
          setAsOf(kRes.data.as_of);
          setStats(kRes.data.stats);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tenantSlug]);

  const predikatBars = useMemo(() => {
    const p = stats?.predikat_pct;
    if (!p) return [];
    return [
      { name: 'A', label: 'Sangat Baik', value: p.A, color: '#10b981' },
      { name: 'B', label: 'Baik', value: p.B, color: '#6366f1' },
      { name: 'C', label: 'Cukup', value: p.C, color: '#f59e0b' },
      { name: 'D', label: 'Perlu Pembinaan', value: p.D, color: '#f43f5e' },
    ];
  }, [stats?.predikat_pct]);

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="kaih"
      badgeText="7 Kebiasaan Anak Indonesia Hebat"
      title="Statistik Program KAIH"
      subtitle={`Pemantauan pembiasaan harian karakter peserta didik ${profile?.nama || 'sekolah'} yang terukur dan transparan.`}
      periodLabel={stats?.period_label}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <ProgramKpiCard
              icon={Users}
              gradient="from-indigo-500 to-violet-600"
              value={stats.participating_students.toLocaleString('id-ID')}
              label="Siswa Berpartisipasi"
              sublabel="Peserta Aktif"
            />
            <ProgramKpiCard
              icon={Sparkles}
              gradient="from-emerald-500 to-teal-600"
              value={
                <>
                  {stats.avg_skor_harian}
                  <span className="text-base font-bold text-slate-400">/7</span>
                </>
              }
              label="Rata-rata Kebiasaan / Hari"
              sublabel="Skor Harian"
            />
            <ProgramKpiCard
              icon={BookOpenCheck}
              gradient="from-sky-500 to-blue-600"
              value={stats.total_entries.toLocaleString('id-ID')}
              label="Total Jurnal Harian"
              sublabel="Terrekam"
            />
            <ProgramKpiCard
              icon={CheckCircle2}
              gradient="from-amber-500 to-orange-600"
              value={`${stats.verified_pct}%`}
              label="Terverifikasi Wali Kelas"
              sublabel="Validasi"
            />
          </div>

          {/* 7 Kebiasaan Horizontal BarChart + Micro Pill Strip */}
          <ProgramChartCard
            title="Capaian 7 Kebiasaan Anak Indonesia Hebat (%)"
            subtitle="Persentase keterlaksanaan tiap kebiasaan dari keseluruhan jurnal harian"
            icon={Sparkles}
            iconColor="bg-indigo-50 text-indigo-600"
          >
            <div className="h-72 w-full">
              <ResponsiveContainer minWidth={0} width="100%" height="100%">
                <BarChart data={stats.habits} layout="vertical" margin={{ top: 4, right: 24, left: 10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                  <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                  <YAxis type="category" dataKey="label" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
                  <Tooltip
                    formatter={(v: unknown) => [`${String(v)}%`, 'Keterlaksanaan']}
                    contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1)', fontSize: '12px' }}
                  />
                  <Bar dataKey="pct" radius={[0, 10, 10, 0]} barSize={22}>
                    {stats.habits?.map((h, idx) => (
                      <Cell key={h.key} fill={HABIT_COLORS[idx % HABIT_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mt-4 pt-4 border-t border-slate-100">
              {stats.habits?.map((h, idx) => (
                <div key={h.key} className="rounded-2xl bg-slate-50 border border-slate-200/70 p-2.5 text-center">
                  <span
                    className="inline-block w-2 h-2 rounded-full mb-1"
                    style={{ backgroundColor: HABIT_COLORS[idx % HABIT_COLORS.length] }}
                  />
                  <p className="text-sm font-black text-slate-900 tabular-nums">{h.pct}%</p>
                  <p className="text-[10px] font-semibold text-slate-500 line-clamp-1 mt-0.5">{h.label}</p>
                </div>
              ))}
            </div>
          </ProgramChartCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {stats.weekly_trend.length > 1 && (
              <ProgramChartCard
                title="Tren Mingguan Skor KAIH"
                subtitle="Rata-rata kebiasaan terlaksana per hari (skala 0–7)"
                icon={TrendingUp}
                iconColor="bg-violet-50 text-violet-600"
              >
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <AreaChart data={stats.weekly_trend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="kaihTrendGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis domain={[0, 7]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)} / 7`, 'Rata-rata Skor']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Area
                        type="monotone"
                        dataKey="avg_skor"
                        stroke="#6366f1"
                        strokeWidth={2.5}
                        fill="url(#kaihTrendGrad)"
                        dot={{ r: 3.5, fill: '#fff', stroke: '#6366f1', strokeWidth: 2 }}
                        activeDot={{ r: 5 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}

            {predikatBars.length > 0 && (
              <ProgramChartCard
                title="Sebaran Predikat Semester"
                subtitle={`Distribusi predikat rekap KAIH (${stats.period_label})`}
                icon={Award}
                iconColor="bg-emerald-50 text-emerald-600"
              >
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)}%`, 'Siswa']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="value" radius={[10, 10, 0, 0]} maxBarSize={52}>
                        {predikatBars?.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}
          </div>
        </div>
      )}
    </PublicProgramPageShell>
  );
};

export default PublicKaihPage;
