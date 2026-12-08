import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Users, CalendarCheck, ClipboardCheck, TrendingUp, Clock } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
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
  type PublicEskulDetailStats,
} from '../../../../api/public-portal.api';
import { PublicProgramPageShell } from './PublicProgramPageShell';

const CARD = 'bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6';

export const PublicEskulDetailPage: React.FC = () => {
  const { tenantSlug = 'smkn1pld', eskulSlug = '' } = useParams<{
    tenantSlug: string;
    eskulSlug: string;
  }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PublicSchoolProfile | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [stats, setStats] = useState<PublicEskulDetailStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      publicPortalApi.getProfile(tenantSlug).catch(() => ({ success: false, data: null })),
      publicPortalApi
        .getInsightEskulDetail(tenantSlug, eskulSlug)
        .catch(() => ({ success: false, data: null })),
    ])
      .then(([pRes, dRes]) => {
        if (cancelled) return;
        if (pRes.success && pRes.data) setProfile(pRes.data);
        if (dRes.success && dRes.data) {
          setEnabled(dRes.data.enabled);
          setAsOf(dRes.data.as_of);
          setStats(dRes.data.stats);
          if (dRes.data.stats?.nama) {
            document.title = `Ekskul ${dRes.data.stats.nama} - ${pRes.data?.nama || 'Portal Sekolah'}`;
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tenantSlug, eskulSlug]);

  const prokerDonut = useMemo(() => {
    const p = stats?.proker_by_status;
    if (!p || p.total <= 0) return [];
    return [
      { name: 'Terlaksana', value: p.terlaksana, color: '#10b981' },
      { name: 'Berjalan', value: p.berjalan, color: '#0ea5e9' },
      { name: 'Rencana', value: p.rencana, color: '#f59e0b' },
    ].filter((x) => x.value > 0);
  }, [stats?.proker_by_status]);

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

  const themeColor = profile?.web_config?.theme_color || '#2563EB';

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="eskul"
      badgeText={stats?.jurusan_nama ? `Ekskul Binaan ${stats.jurusan_nama}` : 'Statistik Ekstrakurikuler'}
      title={stats ? `Ekstrakurikuler ${stats.nama}` : 'Statistik Ekstrakurikuler'}
      subtitle={`Data keaktifan, pertemuan, program kerja, dan capaian ekstrakurikuler pada periode ${stats?.period_label || 'berjalan'}.`}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate(`/portal/${tenantSlug}/program/eskul`)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Semua Ekstrakurikuler (Statistik Global)
            </button>

            {stats.jadwal.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {stats.jadwal?.map((j, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {j.hari.join(', ')} • {j.waktu_mulai}
                    {j.waktu_selesai ? `–${j.waktu_selesai}` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.anggota_count}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Anggota Aktif</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.pertemuan_count}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Pertemuan Tercatat</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
                <TrendingUp className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.avg_hadir ?? '—'}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Rata-rata Hadir / Sesi</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">
                {stats.proker_by_status.terlaksana}/{stats.proker_by_status.total}
              </p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Program Kerja Terlaksana</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {stats.pertemuan_trend.length > 1 && (
              <div className={`${CARD} lg:col-span-2`}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Tren Kehadiran per Pertemuan
                </h2>
                <p className="text-xs text-slate-500 mb-3">Hingga 12 pertemuan terakhir</p>
                <div className="h-60 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <AreaChart data={stats.pertemuan_trend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="eskulHadirGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={themeColor} stopOpacity={0.26} />
                          <stop offset="95%" stopColor={themeColor} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="tanggal" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <Tooltip formatter={(v: unknown) => [`${String(v)} siswa`, 'Hadir']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Area type="monotone" dataKey="jumlah_hadir" stroke={themeColor} strokeWidth={2.5} fill="url(#eskulHadirGrad)" dot={{ r: 3, fill: '#fff', stroke: themeColor }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {prokerDonut.length > 0 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Status Program Kerja
                </h2>
                <p className="text-xs text-slate-500 mb-4">Total {stats.proker_by_status.total} agenda kerja</p>
                <div className="flex items-center gap-5">
                  <div className="w-36 h-36 shrink-0">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <PieChart>
                        <Pie data={prokerDonut} dataKey="value" nameKey="name" innerRadius={42} outerRadius={64} paddingAngle={2} stroke="none">
                          {prokerDonut?.map((e) => (
                            <Cell key={e.name} fill={e.color} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1 space-y-2 text-xs">
                    {prokerDonut?.map((e) => (
                      <div key={e.name} className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-600">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: e.color }} />
                          {e.name}
                        </span>
                        <span className="font-bold text-slate-900">{e.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {stats.proker_by_kategori.length > 0 && (
              <div className={CARD}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Kategori Program Kerja
                </h2>
                <p className="text-xs text-slate-500 mb-4">Distribusi jenis kegiatan</p>
                <div className="h-44 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={stats.proker_by_kategori} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="label" width={130} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip formatter={(v: unknown) => [`${String(v)} agenda`, 'Program']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Bar dataKey="count" fill={themeColor} radius={[0, 8, 8, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {predikatBars.length > 0 && (
              <div className={`${CARD} lg:col-span-2`}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Sebaran Predikat Nilai Ekskul
                </h2>
                <p className="text-xs text-slate-500 mb-4">Proporsi nilai semester ({stats.period_label})</p>
                <div className="h-48 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip formatter={(v: unknown) => [`${String(v)}%`, 'Anggota']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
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

export default PublicEskulDetailPage;
