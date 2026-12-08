import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Medal, ShieldCheck, Award, BarChart3 } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  publicPortalApi,
  type PublicSchoolProfile,
  type PublicInsightKetarunaan,
} from '../../../../api/public-portal.api';
import {
  PublicProgramPageShell,
  ProgramKpiCard,
  ProgramChartCard,
} from './PublicProgramPageShell';

export const PublicKetarunaanPage: React.FC = () => {
  const { tenantSlug = 'smkn1pld' } = useParams<{ tenantSlug: string }>();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PublicSchoolProfile | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [stats, setStats] = useState<PublicInsightKetarunaan | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      publicPortalApi.getProfile(tenantSlug).catch(() => ({ success: false, data: null })),
      publicPortalApi.getInsightKetarunaan(tenantSlug).catch(() => ({ success: false, data: null })),
    ])
      .then(([pRes, kRes]) => {
        if (cancelled) return;
        if (pRes.success && pRes.data) {
          setProfile(pRes.data);
          document.title = `Ringkasan Ketarunaan - ${pRes.data.nama}`;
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

  const pilarBars = useMemo(() => {
    const p = stats?.pilar_avg;
    if (!p) return [];
    return [
      { name: 'Samapta', value: p.samapta, color: '#10b981' },
      { name: 'PBB', value: p.pbb, color: '#6366f1' },
      { name: 'Disiplin', value: p.disiplin, color: '#0ea5e9' },
      { name: 'Mental', value: p.mental, color: '#f59e0b' },
    ];
  }, [stats?.pilar_avg]);

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="ketarunaan"
      badgeText="Pembinaan Karakter & Kedisiplinan"
      title="Ringkasan Program Ketarunaan"
      subtitle={`Statistik agregat pembinaan jasmani, PBB, kedisiplinan, dan karakter taruna ${profile?.nama || 'sekolah'}.`}
      periodLabel={stats?.period_label}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <ProgramKpiCard
              icon={Medal}
              gradient="from-rose-500 to-red-600"
              value={stats.total_taruna.toLocaleString('id-ID')}
              label="Total Taruna Dinilai"
              sublabel="Peserta Program"
            />
            <ProgramKpiCard
              icon={Award}
              gradient="from-indigo-500 to-blue-600"
              value={stats.avg_nilai_akhir ?? '—'}
              label="Rata-rata Nilai Akhir"
              sublabel="Skala 0–100"
            />
            <ProgramKpiCard
              icon={ShieldCheck}
              gradient="from-emerald-500 to-teal-600"
              value={stats.mode_pelatihan === 'FULL_TARUNA' ? 'Full Taruna' : 'Semi Taruna'}
              label="Skema Pembinaan Aktif"
              sublabel="Kurikulum Karakter"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ProgramChartCard
              title="Sebaran Predikat Ketarunaan"
              subtitle="Proporsi capaian predikat seluruh taruna (%)"
              icon={Award}
              iconColor="bg-rose-50 text-rose-600"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer minWidth={0} width="100%" height="100%">
                  <BarChart data={predikatBars} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                    <Tooltip
                      formatter={(v: unknown) => [`${String(v)}%`, 'Taruna']}
                      labelFormatter={(l: unknown) => {
                        const f = predikatBars.find((p) => p.name === l);
                        return f ? `Predikat ${f.name} — ${f.label}` : String(l);
                      }}
                      contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                    <Bar dataKey="value" radius={[10, 10, 0, 0]} maxBarSize={54}>
                      {predikatBars?.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-100 text-center">
                {predikatBars?.map((p) => (
                  <div key={p.name} className="rounded-xl bg-slate-50 py-2 px-1">
                    <p className="text-xs font-black text-slate-900 tabular-nums">{p.value}%</p>
                    <p className="text-[10px] font-bold text-slate-500">Predikat {p.name}</p>
                  </div>
                ))}
              </div>
            </ProgramChartCard>

            <ProgramChartCard
              title="Rata-rata 4 Pilar Penilaian"
              subtitle="Skala 0–100 pada Samapta, PBB, Disiplin, dan Mental"
              icon={BarChart3}
              iconColor="bg-indigo-50 text-indigo-600"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer minWidth={0} width="100%" height="100%">
                  <BarChart data={pilarBars} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                    <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis type="category" dataKey="name" width={68} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
                    <Tooltip
                      formatter={(v: unknown) => [String(v), 'Rata-rata']}
                      contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                    <Bar dataKey="value" radius={[0, 10, 10, 0]} barSize={22}>
                      {pilarBars?.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-100 text-center">
                {pilarBars?.map((p) => (
                  <div key={p.name} className="rounded-xl bg-slate-50 py-2 px-1">
                    <p className="text-xs font-black text-slate-900 tabular-nums">{p.value}</p>
                    <p className="text-[10px] font-bold text-slate-500">{p.name}</p>
                  </div>
                ))}
              </div>
            </ProgramChartCard>
          </div>
        </div>
      )}
    </PublicProgramPageShell>
  );
};

export default PublicKetarunaanPage;
