import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  Loader2,
  Users,
  Sparkles,
  Medal,
  Leaf,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  publicPortalApi,
  type PublicEskulGlobalStats,
  type PublicKaihStats,
  type PublicInsightKetarunaan,
  type PublicEkologiStats,
} from '../../../api/public-portal.api';

export type ProgramTabKey = 'eskul' | 'kaih' | 'ketarunaan' | 'ekologi';

export interface ProgramTabDescriptor {
  key: ProgramTabKey;
  title: string;
  shortLabel: string;
  desc: string;
  to: string;
}

interface PublicPortalProgramTabsProps {
  tabs: ProgramTabDescriptor[];
  tenantSlug: string;
  themeColor?: string;
}

const PREDIKAT_COLORS: Record<string, string> = {
  A: '#10b981',
  B: '#3b82f6',
  C: '#f59e0b',
  D: '#ef4444',
};

const TAB_ICONS: Record<ProgramTabKey, React.FC<{ className?: string }>> = {
  eskul: Users,
  kaih: Sparkles,
  ketarunaan: Medal,
  ekologi: Leaf,
};

export const PublicPortalProgramTabs: React.FC<PublicPortalProgramTabsProps> = ({
  tabs,
  tenantSlug,
  themeColor = '#2563eb',
}) => {
  const defaultTab: ProgramTabKey =
    (tabs.find((t) => t.key === 'eskul')?.key || tabs[0]?.key || 'eskul') as ProgramTabKey;

  const [activeKey, setActiveKey] = useState<ProgramTabKey>(defaultTab);
  const [loadingTab, setLoadingTab] = useState<ProgramTabKey | null>(null);
  const [eskulStats, setEskulStats] = useState<PublicEskulGlobalStats | null | undefined>(undefined);
  const [kaihStats, setKaihStats] = useState<PublicKaihStats | null | undefined>(undefined);
  const [ketarunaanStats, setKetarunaanStats] = useState<PublicInsightKetarunaan | null | undefined>(undefined);
  const [ekologiStats, setEkologiStats] = useState<PublicEkologiStats | null | undefined>(undefined);

  useEffect(() => {
    if (!tabs.some((t) => t.key === activeKey) && tabs[0]) {
      setActiveKey(tabs[0].key);
    }
  }, [tabs, activeKey]);

  useEffect(() => {
    if (!tenantSlug) return;
    let cancelled = false;

    const loadActiveTab = async () => {
      if (activeKey === 'eskul' && eskulStats === undefined) {
        setLoadingTab('eskul');
        try {
          const res = await publicPortalApi.getInsightEskulGlobal(tenantSlug);
          if (!cancelled) setEskulStats(res.success ? res.data?.stats ?? null : null);
        } catch {
          if (!cancelled) setEskulStats(null);
        } finally {
          if (!cancelled) setLoadingTab((cur) => (cur === 'eskul' ? null : cur));
        }
      } else if (activeKey === 'kaih' && kaihStats === undefined) {
        setLoadingTab('kaih');
        try {
          const res = await publicPortalApi.getInsightKaih(tenantSlug);
          if (!cancelled) setKaihStats(res.success ? res.data?.stats ?? null : null);
        } catch {
          if (!cancelled) setKaihStats(null);
        } finally {
          if (!cancelled) setLoadingTab((cur) => (cur === 'kaih' ? null : cur));
        }
      } else if (activeKey === 'ketarunaan' && ketarunaanStats === undefined) {
        setLoadingTab('ketarunaan');
        try {
          const res = await publicPortalApi.getInsightKetarunaan(tenantSlug);
          if (!cancelled) setKetarunaanStats(res.success ? res.data?.stats ?? null : null);
        } catch {
          if (!cancelled) setKetarunaanStats(null);
        } finally {
          if (!cancelled) setLoadingTab((cur) => (cur === 'ketarunaan' ? null : cur));
        }
      } else if (activeKey === 'ekologi' && ekologiStats === undefined) {
        setLoadingTab('ekologi');
        try {
          const res = await publicPortalApi.getInsightEkologi(tenantSlug);
          if (!cancelled) setEkologiStats(res.success ? res.data?.stats ?? null : null);
        } catch {
          if (!cancelled) setEkologiStats(null);
        } finally {
          if (!cancelled) setLoadingTab((cur) => (cur === 'ekologi' ? null : cur));
        }
      }
    };

    void loadActiveTab();
    return () => {
      cancelled = true;
    };
  }, [activeKey, tenantSlug, eskulStats, kaihStats, ketarunaanStats, ekologiStats]);

  const activeTabMeta = tabs.find((t) => t.key === activeKey) || tabs[0];
  if (!activeTabMeta) return null;

  const isLoading = loadingTab === activeKey;

  return (
    <div className="space-y-4 pt-3">
      {/* Header + Switcher Tab Inline */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-blue-600" />
          <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
            Statistik Program Sekolah
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/80">
            {tabs.map((tab) => {
              const Icon = TAB_ICONS[tab.key];
              const isActive = tab.key === activeKey;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveKey(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <Link
            to={activeTabMeta.to}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700 transition"
            title="Buka halaman statistik layar penuh"
          >
            <span>Layar Penuh</span>
            <ExternalLink className="w-3 h-3 text-blue-600" />
          </Link>
        </div>
      </div>

      {/* Inline Live Content Panel */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>Memuat statistik {activeTabMeta.shortLabel}...</span>
          </div>
        ) : activeKey === 'eskul' ? (
          eskulStats ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Ekskul Aktif', val: eskulStats.total_eskul_aktif, sub: 'Unit Kegiatan' },
                  { label: 'Total Keanggotaan', val: eskulStats.total_keanggotaan, sub: 'Partisipasi' },
                  { label: 'Pertemuan & Jurnal', val: eskulStats.total_pertemuan, sub: 'Sesi Latihan' },
                  {
                    label: 'Realisasi Proker',
                    val:
                      eskulStats.proker_terlaksana_pct !== null
                        ? `${eskulStats.proker_terlaksana_pct}%`
                        : '—',
                    sub: `${eskulStats.proker_terlaksana}/${eskulStats.proker_total} Proker`,
                  },
                ].map((k) => (
                  <div key={k.label} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.sub}</div>
                    <div className="text-2xl font-black text-slate-900 mt-1">{k.val}</div>
                    <div className="text-xs font-semibold text-slate-600 mt-0.5">{k.label}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {eskulStats.items.length > 0 && (
                  <div className="lg:col-span-7 space-y-2">
                    <p className="text-xs font-bold text-slate-700">Sebaran Anggota per Ekstrakurikuler (Top 10)</p>
                    <div className="h-64 w-full">
                      <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <BarChart
                          data={eskulStats.items.slice(0, 10)}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                          <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                          <YAxis
                            type="category"
                            dataKey="nama"
                            width={110}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                          />
                          <Tooltip
                            formatter={(v: unknown) => [`${v} siswa`, 'Anggota']}
                            contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                          />
                          <Bar dataKey="anggota_count" fill={themeColor} radius={[0, 8, 8, 0]} barSize={16} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {eskulStats.predikat_pct && (
                  <div className="lg:col-span-5 space-y-2">
                    <p className="text-xs font-bold text-slate-700">Sebaran Predikat Global (%)</p>
                    <div className="h-64 w-full">
                      <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <BarChart
                          data={(['A', 'B', 'C', 'D'] as const).map((k) => ({
                            name: `Predikat ${k}`,
                            key: k,
                            value: eskulStats.predikat_pct?.[k] || 0,
                          }))}
                          margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#475569' }} />
                          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                          <Tooltip formatter={(v: unknown) => [`${v}%`, 'Proporsi']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                          <Bar dataKey="value" radius={[8, 8, 0, 0]} barSize={32}>
                            {(['A', 'B', 'C', 'D'] as const).map((k) => (
                              <Cell key={k} fill={PREDIKAT_COLORS[k]} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>

              {eskulStats.items.length > 0 && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {eskulStats.items.map((item) => (
                    <Link
                      key={item.id}
                      to={`/portal/${tenantSlug}/program/eskul/${item.slug}`}
                      className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[11px] font-semibold text-slate-700 hover:text-blue-700 transition"
                    >
                      {item.nama} <span className="text-slate-400">({item.anggota_count})</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <EmptyProgramState label="Ekstrakurikuler" />
          )
        ) : activeKey === 'kaih' ? (
          kaihStats ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Total Jurnal KAIH', val: kaihStats.total_entries, sub: kaihStats.period_label },
                  { label: 'Siswa Berpartisipasi', val: kaihStats.participating_students, sub: 'Aktif' },
                  { label: 'Terverifikasi', val: `${kaihStats.verified_pct}%`, sub: 'Validasi' },
                  { label: 'Rata-rata Skor Harian', val: kaihStats.avg_skor_harian, sub: 'Skala 100' },
                ].map((k) => (
                  <div key={k.label} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.sub}</div>
                    <div className="text-2xl font-black text-slate-900 mt-1">{k.val}</div>
                    <div className="text-xs font-semibold text-slate-600 mt-0.5">{k.label}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {kaihStats.habits.length > 0 && (
                  <div className="lg:col-span-7 space-y-2">
                    <p className="text-xs font-bold text-slate-700">Capaian 7 Kebiasaan Anak Indonesia Hebat (%)</p>
                    <div className="h-60 w-full">
                      <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <BarChart data={kaihStats.habits} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                          <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                          <YAxis type="category" dataKey="label" width={135} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }} />
                          <Tooltip formatter={(v: unknown) => [`${v}%`, 'Capaian']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                          <Bar dataKey="pct" fill="#8b5cf6" radius={[0, 8, 8, 0]} barSize={16} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {kaihStats.weekly_trend.length > 0 && (
                  <div className="lg:col-span-5 space-y-2">
                    <p className="text-xs font-bold text-slate-700">Tren Mingguan Skor Harian</p>
                    <div className="h-60 w-full">
                      <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <AreaChart data={kaihStats.weekly_trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                          <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                          <Area type="monotone" dataKey="avg_skor" stroke="#8b5cf6" fill="#ede9fe" strokeWidth={2.5} name="Skor Rata-rata" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <EmptyProgramState label="Program KAIH" />
          )
        ) : activeKey === 'ketarunaan' ? (
          ketarunaanStats ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Total Taruna Aktif', val: ketarunaanStats.total_taruna, sub: ketarunaanStats.period_label || 'Semester Aktif' },
                  { label: 'Rata-rata Nilai Akhir', val: ketarunaanStats.avg_nilai_akhir ?? '—', sub: 'Skala 100' },
                  { label: 'Mode Pelatihan', val: ketarunaanStats.mode_pelatihan || 'Reguler', sub: 'Program' },
                ].map((k) => (
                  <div key={k.label} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.sub}</div>
                    <div className="text-2xl font-black text-slate-900 mt-1">{k.val}</div>
                    <div className="text-xs font-semibold text-slate-600 mt-0.5">{k.label}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">Rata-rata 4 Pilar Ketarunaan</p>
                  <div className="h-52 w-full">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <BarChart
                        data={[
                          { name: 'Samapta', value: ketarunaanStats.pilar_avg?.samapta || 0 },
                          { name: 'PBB', value: ketarunaanStats.pilar_avg?.pbb || 0 },
                          { name: 'Disiplin', value: ketarunaanStats.pilar_avg?.disiplin || 0 },
                          { name: 'Mental', value: ketarunaanStats.pilar_avg?.mental || 0 },
                        ]}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                        <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <YAxis type="category" dataKey="name" width={72} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }} />
                        <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                        <Bar dataKey="value" fill="#e11d48" radius={[0, 8, 8, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">Sebaran Predikat Taruna (%)</p>
                  <div className="h-52 w-full">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <BarChart
                        data={(['A', 'B', 'C', 'D'] as const).map((k) => ({
                          name: `Predikat ${k}`,
                          key: k,
                          value: ketarunaanStats.predikat_pct?.[k] || 0,
                        }))}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                        <Tooltip formatter={(v: unknown) => [`${v}%`, 'Proporsi']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                        <Bar dataKey="value" radius={[8, 8, 0, 0]} barSize={32}>
                          {(['A', 'B', 'C', 'D'] as const).map((k) => (
                            <Cell key={k} fill={PREDIKAT_COLORS[k]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <EmptyProgramState label="Ketarunaan" />
          )
        ) : ekologiStats ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Zona Ekologi Aktif', val: ekologiStats.zona_aktif, sub: ekologiStats.period_label },
                { label: 'Kader Adiwiyata', val: ekologiStats.kader_aktif, sub: 'Peserta Didik' },
                { label: 'Bank Sampah', val: `${ekologiStats.bank_sampah?.total_kg || 0} kg`, sub: `${ekologiStats.bank_sampah?.total_transaksi || 0} Transaksi` },
                { label: 'Pohon & Aksi PRLH', val: `${ekologiStats.tanaman?.total_pohon || 0} / ${ekologiStats.aksi_verified?.total || 0}`, sub: 'Pohon / Aksi' },
              ].map((k) => (
                <div key={k.label} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.sub}</div>
                  <div className="text-2xl font-black text-slate-900 mt-1">{k.val}</div>
                  <div className="text-xs font-semibold text-slate-600 mt-0.5">{k.label}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {ekologiStats.inspeksi_aspek && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">Rata-rata Aspek Inspeksi Zona</p>
                  <div className="h-52 w-full">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <BarChart
                        data={[
                          { name: 'Kebersihan', value: ekologiStats.inspeksi_aspek.kebersihan },
                          { name: 'Sanitasi', value: ekologiStats.inspeksi_aspek.sanitasi },
                          { name: 'Air', value: ekologiStats.inspeksi_aspek.air },
                          { name: 'Energi', value: ekologiStats.inspeksi_aspek.energi },
                        ]}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                        <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <YAxis type="category" dataKey="name" width={82} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }} />
                        <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                        <Bar dataKey="value" fill="#10b981" radius={[0, 8, 8, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {ekologiStats.bank_sampah?.by_jenis?.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">Bank Sampah per Jenis (kg)</p>
                  <div className="h-52 w-full">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <BarChart data={ekologiStats.bank_sampah.by_jenis} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#475569' }} />
                        <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <Tooltip formatter={(v: unknown) => [`${v} kg`, 'Berat']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                        <Bar dataKey="kg" fill="#0d9488" radius={[8, 8, 0, 0]} barSize={28} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <EmptyProgramState label="Ekologi & Adiwiyata" />
        )}
      </div>
    </div>
  );
};

const EmptyProgramState: React.FC<{ label: string }> = ({ label }) => (
  <div className="py-10 text-center text-xs text-slate-500">
    Data statistik publik untuk <strong>{label}</strong> belum tersedia pada periode ini.
  </div>
);
