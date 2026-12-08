import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Users, CalendarCheck, ClipboardCheck, Layers, ArrowRight, Search } from 'lucide-react';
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
import { PublicProgramPageShell } from './PublicProgramPageShell';

const CARD = 'bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6';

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
      subtitle={`Ringkasan keaktifan seluruh ekstrakurikuler ${profile?.nama || 'sekolah'} (${stats?.period_label || 'periode berjalan'}). Klik salah satu ekstrakurikuler untuk melihat statistik spesifiknya.`}
      profile={profile}
      loading={loading}
      enabled={enabled}
      hasData={Boolean(stats)}
      asOf={asOf}
    >
      {stats && (
        <div className="space-y-6">
          {/* Global KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                <Layers className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.total_eskul_aktif}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Ekskul Aktif</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.total_keanggotaan.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Total Keanggotaan Aktif</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{stats.total_pertemuan.toLocaleString()}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Total Pertemuan &amp; Jurnal</p>
            </div>
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">
                {stats.proker_terlaksana_pct != null ? `${stats.proker_terlaksana_pct}%` : '—'}
              </p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Proker Terlaksana ({stats.proker_terlaksana}/{stats.proker_total})
              </p>
            </div>
          </div>

          {/* Global Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {topChartItems.length > 0 && (
              <div className={`${CARD} ${predikatBars.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Sebaran Anggota per Ekstrakurikuler
                </h2>
                <p className="text-xs text-slate-500 mb-4">Jumlah peserta didik terdaftar aktif</p>
                <div className="h-72 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={topChartItems} layout="vertical" margin={{ top: 4, right: 20, left: 6, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis type="category" dataKey="nama" width={135} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: '#334155', fontWeight: 600 }} />
                      <Tooltip formatter={(v: unknown) => [`${String(v)} siswa`, 'Anggota']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Bar dataKey="anggota_count" fill={themeColor} radius={[0, 8, 8, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {predikatBars.length > 0 && (
              <div className={`${CARD} lg:col-span-4`}>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                  Sebaran Predikat Global
                </h2>
                <p className="text-xs text-slate-500 mb-4">Proporsi nilai seluruh ekskul (%)</p>
                <div className="h-72 w-full">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={predikatBars} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip formatter={(v: unknown) => [`${String(v)}%`, 'Anggota']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={44}>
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

          {/* Directory Per Ekskul */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Statistik Spesifik Per Ekstrakurikuler</h2>
                <p className="text-xs text-slate-500">Pilih ekstrakurikuler untuk membuka grafik pertemuan, program kerja, dan predikatnya.</p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari ekstrakurikuler..."
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems?.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(`/portal/${tenantSlug}/program/eskul/${item.slug}`)}
                  className="bg-white rounded-2xl border border-slate-200/90 hover:border-blue-400 hover:shadow-md transition-all p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-blue-600 transition-colors">
                        {item.nama}
                      </h3>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    {item.jurusan_nama && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold text-slate-600">
                        Binaan {item.jurusan_nama}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
                    <div>
                      <p className="text-base font-black text-slate-900">{item.anggota_count}</p>
                      <p className="text-[10px] font-semibold text-slate-500">Anggota</p>
                    </div>
                    <div>
                      <p className="text-base font-black text-slate-900">{item.pertemuan_count}</p>
                      <p className="text-[10px] font-semibold text-slate-500">Pertemuan</p>
                    </div>
                    <div>
                      <p className="text-base font-black text-slate-900">
                        {item.proker_terlaksana}/{item.proker_total}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500">Proker</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </PublicProgramPageShell>
  );
};

export default PublicEskulGlobalPage;
