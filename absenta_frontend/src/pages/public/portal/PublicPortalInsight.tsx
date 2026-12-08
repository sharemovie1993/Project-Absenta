import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  GraduationCap,
  CalendarCheck,
  Trophy,
  Briefcase,
  Medal,
  Info,
  Sparkles,
  Leaf,
  Users,
  ArrowRight,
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
import type { PublicSchoolInsight } from '../../../api/public-portal.api';

interface PublicPortalInsightProps {
  insight: PublicSchoolInsight | null;
  schoolName: string;
  tenantSlug?: string;
  themeColor?: string;
}

const CARD = 'bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6';

function formatAsOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const DonutCenter: React.FC<{ value: string; label: string }> = ({ value, label }) => (
  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
    <span className="text-2xl font-black text-slate-900 leading-none">{value}</span>
    <span className="text-[11px] font-semibold text-slate-500 mt-1">{label}</span>
  </div>
);

const Legend: React.FC<{ items: Array<{ name: string; value: string; color: string }> }> = ({ items }) => (
  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
    {items?.map((it) => (
      <span key={it.name} className="flex items-center justify-between gap-2 text-slate-600">
        <span className="flex items-center gap-1.5 truncate">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: it.color }} />
          {it.name}
        </span>
        <span className="font-bold text-slate-900">{it.value}</span>
      </span>
    ))}
  </div>
);

export const PublicPortalInsight: React.FC<PublicPortalInsightProps> = ({
  insight,
  schoolName,
  tenantSlug,
  themeColor = '#2563EB',
}) => {
  const programPages = useMemo(() => {
    if (!insight || !tenantSlug) return [];
    const list: Array<{
      key: string;
      to: string;
      title: string;
      desc: string;
      icon: React.ComponentType<{ className?: string }>;
      iconBg: string;
    }> = [];
    if (insight.enabled?.kaih) {
      list.push({
        key: 'kaih',
        to: `/portal/${tenantSlug}/program/kaih`,
        title: 'Statistik Program KAIH',
        desc: '7 Kebiasaan Anak Indonesia Hebat, tren mingguan & predikat.',
        icon: Sparkles,
        iconBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white',
      });
    }
    if (insight.enabled?.ketarunaan) {
      list.push({
        key: 'ketarunaan',
        to: `/portal/${tenantSlug}/program/ketarunaan`,
        title: 'Ringkasan Ketarunaan',
        desc: 'Sebaran predikat & rata-rata 4 pilar pembinaan taruna.',
        icon: Medal,
        iconBg: 'bg-gradient-to-br from-rose-500 to-red-600 text-white',
      });
    }
    if (insight.enabled?.ekologi) {
      list.push({
        key: 'ekologi',
        to: `/portal/${tenantSlug}/program/ekologi`,
        title: 'Ekologi & Adiwiyata',
        desc: 'Inspeksi zona, bank sampah (kg), tanaman & aksi PRLH.',
        icon: Leaf,
        iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
      });
    }
    if (insight.enabled?.eskul) {
      list.push({
        key: 'eskul',
        to: `/portal/${tenantSlug}/program/eskul`,
        title: 'Statistik Ekstrakurikuler',
        desc: 'Angka global & halaman statistik spesifik per ekstrakurikuler.',
        icon: Users,
        iconBg: 'bg-gradient-to-br from-sky-500 to-blue-600 text-white',
      });
    }
    return list;
  }, [insight, tenantSlug]);

  const hasAnyBlock = Boolean(
    insight &&
      (insight.attendance ||
        insight.academic ||
        insight.achievements ||
        insight.vocational ||
        insight.ketarunaan ||
        programPages.length > 0)
  );

  const academicDonut = useMemo(() => {
    const d = insight?.academic?.distribution_pct;
    if (!d) return [];
    return [
      { name: 'Unggul (≥90)', value: d.unggul, color: '#10b981' },
      { name: 'Baik (80–89)', value: d.baik, color: '#6366f1' },
      { name: 'Cukup Tuntas', value: d.tuntas, color: '#38bdf8' },
      { name: 'Perlu Pendampingan', value: d.belum_tuntas, color: '#f59e0b' },
    ].filter((x) => x.value > 0);
  }, [insight?.academic]);

  const tracerDonut = useMemo(() => {
    const t = insight?.vocational?.tracer;
    if (!t) return [];
    return [
      { name: 'Bekerja', value: t.bekerja_pct, color: '#10b981' },
      { name: 'Kuliah', value: t.kuliah_pct, color: '#6366f1' },
      { name: 'Wirausaha', value: t.wirausaha_pct, color: '#f59e0b' },
      { name: 'Lainnya', value: t.lainnya_pct, color: '#94a3b8' },
    ].filter((x) => x.value > 0);
  }, [insight?.vocational]);

  const pklDonut = useMemo(() => {
    const p = insight?.vocational?.pkl;
    if (!p) return [];
    const other = Math.max(0, p.total - p.selesai - p.aktif);
    return [
      { name: 'Selesai', value: p.selesai, color: '#10b981' },
      { name: 'Sedang PKL', value: p.aktif, color: '#06b6d4' },
      { name: 'Persiapan', value: other, color: '#cbd5e1' },
    ].filter((x) => x.value > 0);
  }, [insight?.vocational]);

  const predikatBars = useMemo(() => {
    const p = insight?.ketarunaan?.predikat_pct;
    if (!p) return [];
    return [
      { name: 'A', label: 'Sangat Baik', value: p.A, color: '#10b981' },
      { name: 'B', label: 'Baik', value: p.B, color: '#6366f1' },
      { name: 'C', label: 'Cukup', value: p.C, color: '#f59e0b' },
      { name: 'D', label: 'Perlu Pembinaan', value: p.D, color: '#f43f5e' },
    ];
  }, [insight?.ketarunaan]);

  const pilarBars = useMemo(() => {
    const p = insight?.ketarunaan?.pilar_avg;
    if (!p) return [];
    return [
      { name: 'Samapta', value: p.samapta },
      { name: 'PBB', value: p.pbb },
      { name: 'Disiplin', value: p.disiplin },
      { name: 'Mental', value: p.mental },
    ];
  }, [insight?.ketarunaan]);

  // Tidak ada blok yang dinyalakan sekolah / sampel terlalu kecil -> section tidak dirender sama sekali.
  if (!insight || !hasAnyBlock) return null;

  const { attendance, academic, achievements, vocational, ketarunaan } = insight;

  return (
    <section id="angka" className="py-16 bg-gradient-to-b from-slate-50 via-white to-slate-50/70 border-t border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div>
          <div
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold mb-3"
            style={{ color: themeColor, borderColor: `${themeColor}40`, backgroundColor: `${themeColor}12` }}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Transparansi Data Sekolah
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Sekolah dalam Angka
          </h2>
          <p className="text-slate-600 text-sm sm:text-base mt-1 max-w-3xl">
            Ringkasan capaian {schoolName} yang dihimpun otomatis dari sistem Absenta. Seluruh angka bersifat
            agregat dan tidak memuat data pribadi siswa maupun guru.
          </p>
        </div>

        {/* KPI ringkas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {attendance?.kbm_pct != null && (
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{attendance.kbm_pct}%</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Kehadiran Siswa di Kelas</p>
            </div>
          )}
          {academic?.avg_score != null && (
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                <GraduationCap className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{academic.avg_score}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Rata-rata Nilai Rapor</p>
            </div>
          )}
          {achievements && (
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
                <Trophy className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{achievements.total_prestasi}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Prestasi Tercatat</p>
            </div>
          )}
          {ketarunaan && (
            <div className={CARD}>
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
                <Medal className="w-5 h-5" />
              </div>
              <p className="text-3xl font-black text-slate-900">{ketarunaan.total_taruna}</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">Siswa Program Ketarunaan</p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* Tren kehadiran */}
          {attendance && attendance.trend.length > 1 && (
            <div className={`${CARD} lg:col-span-2`}>
              <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                Tren Kehadiran Siswa
              </h3>
              <p className="text-xs text-slate-500 mb-3">Periode {insight.period.label}</p>
              <div className="h-64 w-full">
                <ResponsiveContainer minWidth={0} width="100%" height="100%">
                  <AreaChart data={attendance.trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="pubKbmGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={themeColor} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={themeColor} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="bucket" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                    <Tooltip
                      formatter={(v: unknown) => [`${String(v)}%`, 'Kehadiran']}
                      contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="kbm_pct"
                      stroke={themeColor}
                      strokeWidth={2.5}
                      fill="url(#pubKbmGrad)"
                      dot={{ r: 3, strokeWidth: 1.5, fill: '#fff', stroke: themeColor }}
                      activeDot={{ r: 5 }}
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Capaian akademik */}
          {academic && academicDonut.length > 0 && (
            <div className={CARD}>
              <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1">
                Capaian Akademik
              </h3>
              <p className="text-xs text-slate-500 mb-4">{academic.period_label || 'Semester berjalan'}</p>
              <div className="flex items-center gap-5">
                <div className="relative w-36 h-36 shrink-0">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <PieChart>
                      <Pie data={academicDonut} dataKey="value" nameKey="name" innerRadius={46} outerRadius={66} paddingAngle={2} stroke="none">
                        {academicDonut?.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: unknown, n: unknown) => [`${String(v)}%`, String(n)]} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <DonutCenter value={academic.pass_rate_pct != null ? `${academic.pass_rate_pct}%` : '—'} label="Tuntas" />
                </div>
                <div className="flex-1 min-w-0">
                  <Legend items={academicDonut?.map((d) => ({ name: d.name, value: `${d.value}%`, color: d.color }))} />
                </div>
              </div>
            </div>
          )}

          {/* Vokasi */}
          {vocational && (tracerDonut.length > 0 || pklDonut.length > 0) && (
            <div className={CARD}>
              <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide mb-1 flex items-center gap-1.5">
                <Briefcase className="w-4 h-4 text-cyan-600" />
                {vocational.tracer ? 'Jejak Lulusan (Tracer Study)' : 'Praktik Kerja Lapangan'}
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                {vocational.tracer
                  ? `${vocational.tracer.responded} dari ${vocational.tracer.alumni_total} alumni merespons`
                  : vocational.pkl
                  ? `${vocational.pkl.total} siswa • ${vocational.pkl.mitra} mitra industri`
                  : ''}
              </p>
              <div className="flex items-center gap-5">
                <div className="relative w-36 h-36 shrink-0">
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={vocational.tracer ? tracerDonut : pklDonut}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={46}
                        outerRadius={66}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {(vocational.tracer ? tracerDonut : pklDonut)?.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <DonutCenter
                    value={
                      vocational.tracer
                        ? `${vocational.tracer.absorption_pct ?? 0}%`
                        : vocational.pkl && vocational.pkl.total > 0
                        ? `${Math.round((vocational.pkl.selesai / vocational.pkl.total) * 100)}%`
                        : '—'
                    }
                    label={vocational.tracer ? 'Terserap' : 'PKL Selesai'}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <Legend
                    items={(vocational.tracer ? tracerDonut : pklDonut)?.map((d) => ({
                      name: d.name,
                      value: vocational.tracer ? `${d.value}%` : String(d.value),
                      color: d.color,
                    }))}
                  />
                  {vocational.ukk && (
                    <p className="text-xs text-slate-600 mt-3">
                      Sertifikasi kompetensi: <strong className="text-slate-900">{vocational.ukk.certified}</strong> siswa
                      {vocational.ukk.kompeten_pct != null ? ` (${vocational.ukk.kompeten_pct}% kompeten)` : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Ketarunaan */}
          {ketarunaan && (
            <div className={`${CARD} lg:col-span-2`}>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1 mb-4">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                    <Medal className="w-4 h-4 text-rose-600" />
                    Ringkasan Ketarunaan
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ketarunaan.period_label || 'Semester berjalan'}
                    {ketarunaan.mode_pelatihan
                      ? ` • ${ketarunaan.mode_pelatihan === 'FULL_TARUNA' ? 'Full Taruna' : 'Semi Taruna'}`
                      : ''}
                  </p>
                </div>
                {ketarunaan.avg_nilai_akhir != null && (
                  <p className="text-sm text-slate-600">
                    Rata-rata nilai akhir <strong className="text-slate-900 text-lg">{ketarunaan.avg_nilai_akhir}</strong>
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <p className="text-xs font-bold text-slate-500 mb-2">Sebaran Predikat</p>
                  <div className="h-48 w-full">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <BarChart data={predikatBars} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 700 }} />
                        <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                        <Tooltip
                          formatter={(v: unknown) => [`${String(v)}%`, 'Siswa']}
                          labelFormatter={(l: unknown) => {
                            const f = predikatBars.find((p) => p.name === l);
                            return f ? `Predikat ${f.name} — ${f.label}` : String(l);
                          }}
                          contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                        />
                        <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={44}>
                          {predikatBars?.map((e) => (
                            <Cell key={e.name} fill={e.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-500 mb-2">Rata-rata 4 Pilar Penilaian</p>
                  <div className="h-48 w-full">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <BarChart data={pilarBars} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                        <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <YAxis type="category" dataKey="name" width={64} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#475569', fontWeight: 600 }} />
                        <Tooltip formatter={(v: unknown) => [String(v), 'Rata-rata']} contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                        <Bar dataKey="value" fill={themeColor} radius={[0, 8, 8, 0]} barSize={16} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {programPages.length > 0 && (
          <div className="space-y-3 pt-2">
            <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
              Halaman Statistik Program Sekolah
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {programPages?.map((p) => {
                const Icon = p.icon;
                return (
                  <Link
                    key={p.key}
                    to={p.to}
                    className="bg-white rounded-3xl border border-slate-200/90 hover:border-blue-400 shadow-xs hover:shadow-lg hover:-translate-y-0.5 p-5 transition-all flex flex-col justify-between gap-4 group"
                  >
                    <div className="space-y-2.5">
                      <div className={`w-11 h-11 rounded-2xl shadow-sm flex items-center justify-center ${p.iconBg}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-extrabold text-slate-900 group-hover:text-blue-600 transition-colors">
                        {p.title}
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed">{p.desc}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600">
                      Buka Statistik Lengkap <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <p className="flex items-start gap-2 text-[11px] text-slate-500">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            Data diperbarui otomatis per {formatAsOf(insight.as_of)}. Angka dibulatkan dan hanya ditampilkan bila
            jumlah sampel memadai, demi menjaga privasi peserta didik.
          </span>
        </p>
      </div>
    </section>
  );
};

export default PublicPortalInsight;
