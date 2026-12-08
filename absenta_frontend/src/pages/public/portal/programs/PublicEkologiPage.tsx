import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Leaf, Recycle, TreePine, MapPin, ShieldCheck, Award } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  publicPortalApi,
  type PublicSchoolProfile,
  type PublicEkologiStats,
} from '../../../../api/public-portal.api';
import {
  PublicProgramPageShell,
  ProgramKpiCard,
  ProgramChartCard,
} from './PublicProgramPageShell';

const SAMPAH_COLORS = ['#10b981', '#0ea5e9', '#f59e0b', '#6366f1', '#f43f5e', '#94a3b8'];

export const PublicEkologiPage: React.FC = () => {
  const { tenantSlug = 'smkn1pld' } = useParams<{ tenantSlug: string }>();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PublicSchoolProfile | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [stats, setStats] = useState<PublicEkologiStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      publicPortalApi.getProfile(tenantSlug).catch(() => ({ success: false, data: null })),
      publicPortalApi.getInsightEkologi(tenantSlug).catch(() => ({ success: false, data: null })),
    ])
      .then(([pRes, eRes]) => {
        if (cancelled) return;
        if (pRes.success && pRes.data) {
          setProfile(pRes.data);
          document.title = `Program Ekologi & Adiwiyata - ${pRes.data.nama}`;
        }
        if (eRes.success && eRes.data) {
          setEnabled(eRes.data.enabled);
          setAsOf(eRes.data.as_of);
          setStats(eRes.data.stats);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tenantSlug]);

  const aspekInspeksiBars = useMemo(() => {
    const a = stats?.inspeksi_aspek;
    if (!a) return [];
    return [
      { name: 'Kebersihan', value: a.kebersihan, color: '#10b981' },
      { name: 'Sanitasi', value: a.sanitasi, color: '#0ea5e9' },
      { name: 'Konservasi Air', value: a.air, color: '#6366f1' },
      { name: 'Konservasi Energi', value: a.energi, color: '#f59e0b' },
    ];
  }, [stats?.inspeksi_aspek]);

  const predikatBars = useMemo(() => {
    const p = stats?.predikat_pct;
    if (!p) return [];
    return [
      { name: 'A', value: p.A, color: '#10b981' },
      { name: 'B', value: p.B, color: '#6366f1' },
      { name: 'C', value: p.C, color: '#f59e0b' },
      { name: 'D', value: p.D, color: '#f43f5e' },
    ];
  }, [stats?.predikat_pct]);

  const healthyTreePct =
    stats && stats.tanaman.total_pohon > 0
      ? Math.round((stats.tanaman.sehat_count / stats.tanaman.total_pohon) * 100)
      : 0;

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="ekologi"
      badgeText="Gerakan Peduli & Berbudaya Lingkungan (Adiwiyata)"
      title="Statistik Ekologi Sekolah"
      subtitle={`Capaian program lingkungan hidup, pengelolaan bank sampah, penghijauan, dan aksi PRLH ${profile?.nama || 'sekolah'}.`}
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
              icon={MapPin}
              gradient="from-emerald-500 to-teal-600"
              value={stats.zona_aktif}
              label="Zona Ekologi Aktif"
              sublabel={`${stats.kader_aktif} Kader`}
            />
            <ProgramKpiCard
              icon={Recycle}
              gradient="from-sky-500 to-blue-600"
              value={
                <>
                  {stats.bank_sampah.total_kg}{' '}
                  <span className="text-sm font-bold text-slate-400">kg</span>
                </>
              }
              label="Total Bank Sampah"
              sublabel={`${stats.bank_sampah.total_transaksi} setor`}
            />
            <ProgramKpiCard
              icon={TreePine}
              gradient="from-teal-500 to-emerald-600"
              value={stats.tanaman.total_pohon.toLocaleString('id-ID')}
              label="Total Tanaman Sekolah"
              sublabel={`${healthyTreePct}% Sehat`}
            />
            <ProgramKpiCard
              icon={Leaf}
              gradient="from-amber-500 to-orange-600"
              value={stats.aksi_verified.total.toLocaleString('id-ID')}
              label="Aksi PRLH Terverifikasi"
              sublabel="Kontribusi Siswa"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {aspekInspeksiBars.length > 0 && (
              <ProgramChartCard
                title="Rata-rata Skor Inspeksi Zona"
                subtitle={`Dari ${stats.total_inspeksi} inspeksi (maksimal 25 per aspek)`}
                icon={ShieldCheck}
                iconColor="bg-emerald-50 text-emerald-600"
                rightSlot={
                  stats.avg_skor_inspeksi != null ? (
                    <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-700 tabular-nums">
                      Skor {stats.avg_skor_inspeksi} / 100
                    </span>
                  ) : null
                }
              >
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={aspekInspeksiBars} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" domain={[0, 25]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="name" width={118} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)} / 25`, 'Rata-rata']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="value" radius={[0, 10, 10, 0]} barSize={20}>
                        {aspekInspeksiBars?.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}

            {stats.bank_sampah.by_jenis.length > 0 && (
              <ProgramChartCard
                title="Komposisi Bank Sampah (kg)"
                subtitle="Sebaran jenis sampah yang berhasil dipilah & dikelola"
                icon={Recycle}
                iconColor="bg-sky-50 text-sky-600"
              >
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="relative w-44 h-44 shrink-0">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stats.bank_sampah.by_jenis}
                          dataKey="kg"
                          nameKey="label"
                          innerRadius={50}
                          outerRadius={74}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {stats.bank_sampah.by_jenis?.map((s, idx) => (
                            <Cell key={s.jenis} fill={SAMPAH_COLORS[idx % SAMPAH_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(v: unknown, n: unknown) => [`${String(v)} kg`, String(n)]}
                          contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xl font-black text-slate-900 tabular-nums leading-none">
                        {stats.bank_sampah.total_kg}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 mt-0.5">kg total</span>
                    </div>
                  </div>
                  <div className="flex-1 w-full space-y-2 text-xs">
                    {stats.bank_sampah.by_jenis?.map((s, idx) => (
                      <div
                        key={s.jenis}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-50"
                      >
                        <span className="flex items-center gap-2 text-slate-700 font-semibold truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: SAMPAH_COLORS[idx % SAMPAH_COLORS.length] }}
                          />
                          {s.label}
                        </span>
                        <span className="font-black text-slate-900 tabular-nums shrink-0">{s.kg} kg</span>
                      </div>
                    ))}
                  </div>
                </div>
              </ProgramChartCard>
            )}

            {stats.aksi_verified.by_aspek.length > 0 && (
              <ProgramChartCard
                title="Aksi PRLH Terverifikasi per Aspek"
                subtitle="Kontribusi nyata aksi peduli lingkungan yang disetujui"
                icon={Leaf}
                iconColor="bg-teal-50 text-teal-600"
              >
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={stats.aksi_verified.by_aspek} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="label" width={142} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)} aksi`, 'Terverifikasi']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="count" fill="#10b981" radius={[0, 10, 10, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}

            {predikatBars.length > 0 && (
              <ProgramChartCard
                title="Sebaran Predikat Ekologi Semester"
                subtitle="Proporsi predikat partisipasi ekologi siswa (%)"
                icon={Award}
                iconColor="bg-amber-50 text-amber-600"
              >
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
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

export default PublicEkologiPage;
