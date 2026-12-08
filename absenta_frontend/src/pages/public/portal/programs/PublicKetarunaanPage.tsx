import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Medal, ShieldCheck, Award } from 'lucide-react';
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
import { PublicProgramPageShell } from './PublicProgramPageShell';

const CARD = 'bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6';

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
      subtitle={`Statistik agregat pembinaan ketarunaan ${profile?.nama || 'sekolah'} pada periode ${stats?.period_label || 'berjalan'}.`}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
                <Medal className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.total_taruna.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Total Taruna Dinilai</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                <Award className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.avg_nilai_akhir ?? '—'}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Rata-rata Nilai Akhir</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <p className="text-2xl font-black text-slate-900">
                {stats.mode_pelatihan === 'FULL_TARUNA' ? 'Full Taruna' : 'Semi Taruna'}
              </p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Skema Pembinaan Aktif</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className={CARD}>
              <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                Sebaran Predikat Ketarunaan
              </h2>
              <p className="text-xs text-slate-500 mb-4">Proporsi predikat seluruh taruna (%)</p>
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
                      contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                    />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={52}>
                      {predikatBars?.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className={CARD}>
              <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                Rata-rata 4 Pilar Penilaian
              </h2>
              <p className="text-xs text-slate-500 mb-4">Skala 0–100 pada Samapta, PBB, Disiplin, dan Mental</p>
              <div className="h-60 w-full">
                <ResponsiveContainer minWidth={0} width="100%" height="100%">
                  <BarChart data={pilarBars} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                    <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis type="category" dataKey="name" width={68} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
                    <Tooltip formatter={(v: unknown) => [String(v), 'Rata-rata']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                    <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={20}>
                      {pilarBars?.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </PublicProgramPageShell>
  );
};

export default PublicKetarunaanPage;
