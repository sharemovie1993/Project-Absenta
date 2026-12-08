import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Leaf, Recycle, TreePine, MapPin } from 'lucide-react';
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
import { PublicProgramPageShell } from './PublicProgramPageShell';

const CARD = 'bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6';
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

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="ekologi"
      badgeText="Gerakan Peduli & Berbudaya Lingkungan (Adiwiyata)"
      title="Statistik Ekologi Sekolah"
      subtitle={`Capaian program lingkungan hidup, bank sampah, penghijauan, dan aksi PRLH ${profile?.nama || 'sekolah'} pada periode ${stats?.period_label || 'berjalan'}.`}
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
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <MapPin className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.zona_aktif}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Zona Ekologi • {stats.kader_aktif} Kader
              </p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
                <Recycle className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">
                {stats.bank_sampah.total_kg} <span className="text-sm font-bold text-slate-400">kg</span>
              </p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Bank Sampah ({stats.bank_sampah.total_transaksi} transaksi)
              </p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center mb-3">
                <TreePine className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.tanaman.total_pohon.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Tanaman ({stats.tanaman.sehat_count.toLocaleString()} sehat)
              </p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
                <Leaf className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.aksi_verified.total.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Aksi PRLH Terverifikasi
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {aspekInspeksiBars.length > 0 && (
              <div className={CARD}>
                <div className="flex items-end justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                      Rata-rata Skor Inspeksi Zona
                    </h2>
                    <p className="text-xs text-slate-500">Dari {stats.total_inspeksi} inspeksi (maks 25 per aspek)</p>
                  </div>
                  {stats.avg_skor_inspeksi != null && (
                    <span className="text-lg font-black text-emerald-600">{stats.avg_skor_inspeksi}/100</span>
                  )}
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={aspekInspeksiBars} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" domain={[0, 25]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="name" width={115} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip formatter={(v: unknown) => [`${String(v)} / 25`, 'Rata-rata']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={18}>
                        {aspekInspeksiBars?.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {stats.bank_sampah.by_jenis.length > 0 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Komposisi Bank Sampah (kg)
                </h2>
                <p className="text-xs text-slate-500 mb-4">Total {stats.bank_sampah.total_kg} kg sampah terpilah</p>
                <div className="flex items-center gap-5">
                  <div className="w-40 h-40 shrink-0">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stats.bank_sampah.by_jenis}
                          dataKey="kg"
                          nameKey="label"
                          innerRadius={44}
                          outerRadius={68}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {stats.bank_sampah.by_jenis?.map((s, idx) => (
                            <Cell key={s.jenis} fill={SAMPAH_COLORS[idx % SAMPAH_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: unknown, n: unknown) => [`${String(v)} kg`, String(n)]} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1 space-y-1.5 text-xs">
                    {stats.bank_sampah.by_jenis?.map((s, idx) => (
                      <div key={s.jenis} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-slate-600 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: SAMPAH_COLORS[idx % SAMPAH_COLORS.length] }}
                          />
                          {s.label}
                        </span>
                        <span className="font-bold text-slate-900 shrink-0">{s.kg} kg</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {stats.aksi_verified.by_aspek.length > 0 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Aksi PRLH Terverifikasi per Aspek
                </h2>
                <p className="text-xs text-slate-500 mb-4">Jumlah aksi peduli lingkungan yang disetujui</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={stats.aksi_verified.by_aspek} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="label" width={140} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip formatter={(v: unknown) => [`${String(v)} aksi`, 'Terverifikasi']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Bar dataKey="count" fill="#10b981" radius={[0, 8, 8, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {predikatBars.length > 0 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Sebaran Predikat Ekologi Semester
                </h2>
                <p className="text-xs text-slate-500 mb-4">Proporsi predikat partisipasi ekologi siswa (%)</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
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

export default PublicEkologiPage;
