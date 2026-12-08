import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarCheck,
  ClipboardCheck,
  Layers,
  ArrowRight,
  Search,
  Award,
  BarChart3,
} from 'lucide-react';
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
  type PublicEskulGlobalStats,
} from '../../../../api/public-portal.api';
import {
  PublicProgramPageShell,
  ProgramKpiCard,
  ProgramChartCard,
} from './PublicProgramPageShell';

const CARD_ACCENTS = [
  'from-blue-500 to-indigo-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-violet-500 to-purple-600',
  'from-rose-500 to-pink-600',
  'from-sky-500 to-cyan-600',
];

export const PublicEskulGlobalPage: React.FC = () => {
  const { tenantSlug = 'smkn1pld' } = useParams<{ tenantSlug: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PublicSchoolProfile | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [stats, setStats] = useState<PublicEskulGlobalStats | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      publicPortalApi.getProfile(tenantSlug).catch(() => ({ success: false, data: null })),
      publicPortalApi.getInsightEskulGlobal(tenantSlug).catch(() => ({ success: false, data: null })),
    ])
      .then(([pRes, eRes]) => {
        if (cancelled) return;
        if (pRes.success && pRes.data) {
          setProfile(pRes.data);
          document.title = `Statistik Ekstrakurikuler - ${pRes.data.nama}`;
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

  const filteredItems = useMemo(() => {
    const list = stats?.items || [];
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (i) =>
        i.nama.toLowerCase().includes(q) ||
        (i.jurusan_nama && i.jurusan_nama.toLowerCase().includes(q))
    );
  }, [stats?.items, search]);

  const topChartItems = useMemo(() => (stats?.items || []).slice(0, 12), [stats?.items]);
  const maxAnggota = useMemo(
    () => Math.max(1, ...(stats?.items?.map((i) => i.anggota_count) || [1])),
    [stats?.items]
  );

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
      badgeText="Ekstrakurikuler Sekolah — Statistik Global & Per Ekskul"
      title="Statistik Ekstrakurikuler"
      subtitle={`Ringkasan keaktifan seluruh ekstrakurikuler ${profile?.nama || 'sekolah'}. Klik salah satu ekstrakurikuler di bawah untuk melihat statistik spesifiknya.`}
      periodLabel={stats?.period_label}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-6">
          {/* Global KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <ProgramKpiCard
              icon={Layers}
              gradient="from-indigo-500 to-blue-600"
              value={stats.total_eskul_aktif}
              label="Ekskul Aktif"
              sublabel="Unit Kegiatan"
            />
            <ProgramKpiCard
              icon={Users}
              gradient="from-emerald-500 to-teal-600"
              value={stats.total_keanggotaan.toLocaleString('id-ID')}
              label="Total Keanggotaan Aktif"
              sublabel="Partisipasi"
            />
            <ProgramKpiCard
              icon={CalendarCheck}
              gradient="from-sky-500 to-cyan-600"
              value={stats.total_pertemuan.toLocaleString('id-ID')}
              label="Total Pertemuan & Jurnal"
              sublabel="Sesi Latihan"
            />
            <ProgramKpiCard
              icon={ClipboardCheck}
              gradient="from-amber-500 to-orange-600"
              value={stats.proker_terlaksana_pct != null ? `${stats.proker_terlaksana_pct}%` : '—'}
              label="Realisasi Program Kerja"
              sublabel={`${stats.proker_terlaksana}/${stats.proker_total} Proker`}
            />
          </div>

          {/* Global Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {topChartItems.length > 0 && (
              <ProgramChartCard
                title="Sebaran Anggota per Ekstrakurikuler"
                subtitle="Jumlah peserta didik terdaftar aktif pada semester berjalan"
                icon={BarChart3}
                iconColor="bg-blue-50 text-blue-600"
                className={predikatBars.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'}
              >
                <div className="h-72 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={topChartItems} layout="vertical" margin={{ top: 4, right: 20, left: 6, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="nama" width={140} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)} siswa`, 'Anggota']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="anggota_count" fill={themeColor} radius={[0, 10, 10, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ProgramChartCard>
            )}

            {predikatBars.length > 0 && (
              <ProgramChartCard
                title="Sebaran Predikat Global"
                subtitle="Proporsi nilai seluruh ekskul (%)"
                icon={Award}
                iconColor="bg-emerald-50 text-emerald-600"
                className="lg:col-span-4"
              >
                <div className="h-72 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip
                        formatter={(v: unknown) => [`${String(v)}%`, 'Anggota']}
                        contentStyle={{ borderRadius: '14px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="value" radius={[10, 10, 0, 0]} maxBarSize={46}>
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

          {/* Directory Per Ekskul */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                  Statistik Spesifik Per Ekstrakurikuler
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih ekstrakurikuler untuk membuka grafik pertemuan, program kerja, dan predikatnya.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama ekskul atau jurusan..."
                  className="w-full h-10 rounded-2xl border border-slate-200 bg-white pl-10 pr-3.5 text-xs font-medium shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems?.map((item, idx) => {
                const pctWidth = Math.max(8, Math.round((item.anggota_count / maxAnggota) * 100));
                const accent = CARD_ACCENTS[idx % CARD_ACCENTS.length];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(`/portal/${tenantSlug}/program/eskul/${item.slug}`)}
                    className="relative overflow-hidden bg-white rounded-3xl border border-slate-200/80 hover:border-blue-400 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
                  >
                    <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${accent}`} />
                    <div className="space-y-2 pt-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-blue-600 transition-colors">
                          {item.nama}
                        </h3>
                        <span className="w-7 h-7 rounded-xl bg-slate-100 group-hover:bg-blue-50 text-slate-500 group-hover:text-blue-600 flex items-center justify-center shrink-0 transition-colors">
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                      {item.jurusan_nama && (
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">
                          Binaan {item.jurusan_nama}
                        </span>
                      )}
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden mt-2">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${accent}`}
                          style={{ width: `${pctWidth}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
                      <div className="rounded-xl bg-slate-50 py-1.5">
                        <p className="text-sm font-black text-slate-900 tabular-nums">{item.anggota_count}</p>
                        <p className="text-[10px] font-semibold text-slate-500">Anggota</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 py-1.5">
                        <p className="text-sm font-black text-slate-900 tabular-nums">{item.pertemuan_count}</p>
                        <p className="text-[10px] font-semibold text-slate-500">Sesi</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 py-1.5">
                        <p className="text-sm font-black text-slate-900 tabular-nums">
                          {item.proker_terlaksana}/{item.proker_total}
                        </p>
                        <p className="text-[10px] font-semibold text-slate-500">Proker</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </PublicProgramPageShell>
  );
};

export default PublicEskulGlobalPage;
