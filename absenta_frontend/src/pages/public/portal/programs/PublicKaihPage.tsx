import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Sparkles, CheckCircle2, Users, BookOpenCheck } from 'lucide-react';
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
import { PublicProgramPageShell } from './PublicProgramPageShell';

const CARD = 'bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6';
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

  const themeColor = profile?.web_config?.theme_color || '#2563EB';

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="kaih"
      badgeText="7 Kebiasaan Anak Indonesia Hebat"
      title="Statistik Program KAIH"
      subtitle={`Ringkasan pembiasaan harian peserta didik ${profile?.nama || 'sekolah'} pada periode ${stats?.period_label || 'berjalan'}.`}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.participating_students.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Siswa Berpartisipasi</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <Sparkles className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.avg_skor_harian}<span className="text-base font-bold text-slate-400">/7</span></p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Rata-rata Kebiasaan/Hari</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
                <BookOpenCheck className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.total_entries.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Total Jurnal Harian</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.verified_pct}%</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Terverifikasi Wali Kelas</p>
            </div>
          </div>

          {/* 7 Kebiasaan Horizontal BarChart */}
          <div className={CARD}>
            <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
              Capaian 7 Kebiasaan Anak Indonesia Hebat (%)
            </h2>
            <p className="text-xs text-slate-500 mb-4">Persentase pelaksanaan tiap kebiasaan dari seluruh jurnal harian.</p>
            <div className="h-72 w-full">
              <ResponsiveContainer minWidth={0} width="100%" height="100%">
                <BarChart data={stats.habits} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                  <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                  <YAxis type="category" dataKey="label" width={145} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
                  <Tooltip formatter={(v: unknown) => [`${String(v)}%`, 'Keterlaksanaan']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                  <Bar dataKey="pct" radius={[0, 8, 8, 0]} barSize={20}>
                    {stats.habits?.map((h, idx) => (
                      <Cell key={h.key} fill={HABIT_COLORS[idx % HABIT_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {stats.weekly_trend.length > 1 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Tren Mingguan Skor KAIH
                </h2>
                <p className="text-xs text-slate-500 mb-3">Rata-rata kebiasaan per hari (skala 0–7)</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <AreaChart data={stats.weekly_trend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="kaihTrendGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={themeColor} stopOpacity={0.28} />
                          <stop offset="95%" stopColor={themeColor} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis domain={[0, 7]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <Tooltip formatter={(v: unknown) => [`${String(v)} / 7`, 'Rata-rata Skor']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Area type="monotone" dataKey="avg_skor" stroke={themeColor} strokeWidth={2.5} fill="url(#kaihTrendGrad)" dot={{ r: 3, fill: '#fff', stroke: themeColor }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {predikatBars.length > 0 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Sebaran Predikat Semester
                </h2>
                <p className="text-xs text-slate-500 mb-3">Distribusi predikat rekap KAIH ({stats.period_label})</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip formatter={(v: unknown) => [`${String(v)}%`, 'Siswa']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={48}>
                        {predikatBars?.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </PublicProgramPageShell>
  );
};

export default PublicKaihPage;
