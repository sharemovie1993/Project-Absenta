import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Users,
  CalendarCheck,
  ClipboardCheck,
  TrendingUp,
  Clock,
  Award,
  BarChart3,
} from 'lucide-react';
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
import {
  PublicProgramPageShell,
  ProgramKpiCard,
  ProgramChartCard,
} from './PublicProgramPageShell';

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
  const prokerDonePct =
    stats && stats.proker_by_status.total > 0
      ? Math.round((stats.proker_by_status.terlaksana / stats.proker_by_status.total) * 100)
      : 0;

  return (
    <PublicProgramPageShell
      tenantSlug={tenantSlug}
      activeProgram="eskul"
      badgeText={stats?.jurusan_nama ? `Ekskul Binaan ${stats.jurusan_nama}` : 'Statistik Ekstrakurikuler'}
      title={stats ? `Ekstrakurikuler ${stats.nama}` : 'Statistik Ekstrakurikuler'}
      subtitle="Data keaktifan anggota, tren pertemuan, realisasi program kerja, dan sebaran predikat."
      periodLabel={stats?.period_label}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-5">
          {/* Breadcrumb & Jadwal Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate(`/portal/${tenantSlug}/program/eskul`)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Semua Ekstrakurikuler (Statistik Global)
            </button>

            {stats.jadwal.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {stats.jadwal?.map((j, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-bold text-blue-700"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {j.hari.join(', ')} • {j.waktu_mulai}
                    {j.waktu_selesai ? `–${j.waktu_selesai}` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <ProgramKpiCard
              icon={Users}
              gradient="from-emerald-500 to-teal-600"
              value={stats.anggota_count}
              label="Anggota Aktif"
              sublabel="Peserta Didik"
            />
            <ProgramKpiCard
              icon={CalendarCheck}
              gradient="from-indigo-500 to-blue-600"
              value={stats.pertemuan_count}
              label="Pertemuan Tercatat"
              sublabel="Jurnal Latihan"
            />
            <ProgramKpiCard
              icon={TrendingUp}
              gradient="from-sky-500 to-cyan-600"
              value={stats.avg_hadir ?? '—'}
              label="Rata-rata Hadir / Sesi"
              sublabel="Kehadiran"
            />
            <ProgramKpiCard
              icon={ClipboardCheck}
              gradient="from-amber-500 to-orange-600"
              value={`${stats.proker_by_status.terlaksana}/${stats.proker_by_status.total}`}
              label="Program Kerja Terlaksana"
              sublabel={stats.proker_by_status.total > 0 ? `${prokerDonePct}%` : undefined}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {stats.pertemuan_trend.length > 1 && (
              <ProgramChartCard
                title="Tren Kehadiran per Pertemuan"
                subtitle="Jumlah peserta hadir pada hingga 12 pertemuan terakhir"
                icon={TrendingUp}
                iconColor="bg-blue-50 text-blue-600"
                className="lg:col-span-2"
              >
                <div className="h-60 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <AreaChart data={stats.pertemuan_trend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="eskulHadirGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={themeColor} stopOpacity={0.28} />
                          <stop offset="95%" stopColor={themeColor} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="tanggal" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)} siswa`, 'Hadir']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Area
                        type="monotone"
                        dataKey="jumlah_hadir"
                        stroke={themeColor}
                        strokeWidth={2.5}
                        fill="url(#eskulHadirGrad)"
                        dot={{ r: 3.5, fill: '#fff', stroke: themeColor, strokeWidth: 2 }}
                        activeDot={{ r: 5 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}

            {prokerDonut.length > 0 && (
              <ProgramChartCard
                title="Status Program Kerja"
                subtitle={`Total ${stats.proker_by_status.total} agenda kerja`}
                icon={ClipboardCheck}
                iconColor="bg-emerald-50 text-emerald-600"
              >
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="relative w-40 h-40 shrink-0">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <PieChart>
                        <Pie data={prokerDonut} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={2} stroke="none">
                          {prokerDonut?.map((e) => (
                            <Cell key={e.name} fill={e.color} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xl font-black text-slate-900 tabular-nums leading-none">
                        {prokerDonePct}%
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 mt-0.5">Terlaksana</span>
                    </div>
                  </div>
                  <div className="flex-1 w-full space-y-2 text-xs">
                    {prokerDonut?.map((e) => (
                      <div key={e.name} className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-50">
                        <span className="flex items-center gap-2 text-slate-700 font-semibold">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: e.color }} />
                          {e.name}
                        </span>
                        <span className="font-black text-slate-900 tabular-nums">{e.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </ProgramChartCard>
            )}

            {stats.proker_by_kategori.length > 0 && (
              <ProgramChartCard
                title="Kategori Program Kerja"
                subtitle="Distribusi jenis kegiatan sepanjang periode"
                icon={BarChart3}
                iconColor="bg-indigo-50 text-indigo-600"
              >
                <div className="h-44 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={stats.proker_by_kategori} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="label" width={132} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)} agenda`, 'Program']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="count" fill={themeColor} radius={[0, 10, 10, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}

            {predikatBars.length > 0 && (
              <ProgramChartCard
                title="Sebaran Predikat Nilai Ekskul"
                subtitle={`Proporsi predikat anggota (${stats.period_label})`}
                icon={Award}
                iconColor="bg-amber-50 text-amber-600"
                className="lg:col-span-2"
              >
                <div className="h-48 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)}%`, 'Anggota']}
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

export default PublicEskulDetailPage;
