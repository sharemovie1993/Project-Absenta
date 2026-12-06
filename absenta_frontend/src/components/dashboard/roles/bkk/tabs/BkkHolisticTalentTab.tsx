import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  Compass,
  GraduationCap,
  HeartHandshake,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  dashboardHolisticApi,
  type BkkReadinessTier,
} from '@/api/dashboard-holistic.api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

type TalentFilter = 'ALL' | BkkReadinessTier | 'BK_PENDAMPINGAN' | 'KARIR';

export const BkkHolisticTalentTab: React.FC = React.memo(() => {
  const [jurusanId, setJurusanId] = useState<string>('');
  const [detailTab, setDetailTab] = useState<'talent' | 'bmw'>('talent');
  const [tierFilter, setTierFilter] = useState<TalentFilter>('ALL');
  const [search, setSearch] = useState('');

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['holistic-bkk-analytics', jurusanId],
    queryFn: () =>
      dashboardHolisticApi.getBkkHolistic(jurusanId ? { jurusan_id: jurusanId } : undefined),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const analytics = res?.data;

  const filteredTalent = useMemo(() => {
    const list = analytics?.talent_pool || [];
    const q = search.trim().toLowerCase();
    return list.filter((item) => {
      if (tierFilter === 'TIER_A' && item.tier !== 'TIER_A') return false;
      if (tierFilter === 'TIER_B' && item.tier !== 'TIER_B') return false;
      if (tierFilter === 'TIER_C' && item.tier !== 'TIER_C') return false;
      if (tierFilter === 'BK_PENDAMPINGAN' && item.bk_status !== 'PENDAMPINGAN') return false;
      if (tierFilter === 'KARIR' && !item.has_career_counseling) return false;
      if (q) {
        return (
          item.nama_siswa.toLowerCase().includes(q) ||
          (item.nis || '').toLowerCase().includes(q) ||
          item.kelas_nama.toLowerCase().includes(q) ||
          item.jurusan_nama.toLowerCase().includes(q) ||
          (item.mitra_pkl || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [analytics?.talent_pool, tierFilter, search]);

  const totalCandidates = Math.max(1, analytics?.meta.total_candidates || 0);
  const tierAPct = Math.round(((analytics?.summary.TIER_A || 0) / totalCandidates) * 100);

  return (
    <div className="space-y-4">
      {/* ── FILTER BAR ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
              <Award className="w-3.5 h-3.5 text-emerald-600" />
              Talent Pool Kelas {analytics?.meta.target_tingkat ?? 12}
            </span>
            <select
              value={jurusanId}
              onChange={(e) => setJurusanId(e.target.value)}
              className="text-xs font-bold px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Jurusan</option>
              {(analytics?.jurusan_options || []).map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nama}
                </option>
              ))}
            </select>
            {analytics?.meta.tahun_pelajaran && (
              <span className="text-[11px] font-semibold text-slate-400">
                TP {analytics.meta.tahun_pelajaran}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300"
              title="Privasi terjaga: BKK hanya menerima status clearance BK (Clear / Dalam Pendampingan) dan flag konseling karir, bukan isi catatan konseling sensitif."
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Clearance BK Non-Sensitif Aktif
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-7 px-2 rounded-lg"
              title="Segarkan analitik BKK"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 animate-pulse">
          <div className="lg:col-span-7 h-32 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          <div className="lg:col-span-5 h-32 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
      ) : (
        <>
          {/* ── GLANCE BOARD (2 PANELS) ── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Panel Kiri: Kesiapan Kerja Kelas XII */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  Indeks Kesiapan Kerja (360°)
                </span>
                <Badge variant={tierAPct >= 50 ? 'success' : tierAPct >= 25 ? 'warning' : 'default'} className="text-[10px] font-black">
                  {analytics?.meta.total_candidates ?? 0} Kandidat Kelas {analytics?.meta.target_tingkat ?? 12}
                </Badge>
              </div>

              <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
                <div className="pr-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Tier A · Siap Salur</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-2xl sm:text-3xl font-black text-emerald-600">
                      {analytics?.summary.TIER_A ?? 0}
                    </span>
                    <span className="text-xs font-bold text-slate-400">({tierAPct}%)</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    Skor ≥82 · 0 Pelanggaran · BK Clear
                  </span>
                </div>

                <div className="px-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Skor Rata-Rata</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400">
                      {analytics?.summary.avg_readiness_score != null ? analytics.summary.avg_readiness_score : '—'}
                    </span>
                    <span className="text-xs font-bold text-slate-400">/ 100</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    KBM · PKL · Ketarunaan · Rapor
                  </span>
                </div>

                <div className="pl-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Clearance BK</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-2xl sm:text-3xl font-black text-amber-600">
                      {analytics?.summary.bk_pendampingan ?? 0}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400">Pendampingan</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    {analytics?.summary.career_counseled ?? 0} sudah Konseling Karir
                  </span>
                </div>
              </div>
            </div>

            {/* Panel Kanan: Funnel Rekrutmen & Serapan BMW */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                Funnel Rekrutmen &amp; Serapan BMW
              </span>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-500 font-semibold shrink-0">Funnel Loker:</span>
                  <div className="flex items-center gap-1.5 font-bold text-[11px]">
                    <span className="text-slate-700 dark:text-slate-200">{analytics?.funnel.total ?? 0} Lamar</span>
                    <span className="text-slate-300">→</span>
                    <span className="text-blue-600">{analytics?.funnel.interview ?? 0} Tes/Int</span>
                    <span className="text-slate-300">→</span>
                    <span className="text-emerald-600">
                      {analytics?.funnel.diterima ?? 0} Diterima
                      {analytics?.funnel.acceptance_rate_pct != null ? ` (${analytics.funnel.acceptance_rate_pct}%)` : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-500 font-semibold shrink-0">Tracer BMW:</span>
                  <div className="flex items-center gap-1.5 font-bold text-[11px]">
                    <span className="text-emerald-600">{analytics?.bmw.bekerja ?? 0} Kerja</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-indigo-600">{analytics?.bmw.kuliah ?? 0} Kuliah</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-amber-600">{analytics?.bmw.wirausaha ?? 0} Usaha</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40">
                  <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Serapan Alumni Real:
                  </span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300">
                    {analytics?.bmw.absorbed_pct != null ? `${analytics.bmw.absorbed_pct}%` : 'Belum ada data tracer'}
                    {analytics?.bmw.total ? ` (${analytics.bmw.total} alumni)` : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── DETAIL PANEL: TALENT POOL vs BMW & FUNNEL ── */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDetailTab('talent')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors',
                    detailTab === 'talent'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <Users className="w-3.5 h-3.5" />
                  Talent Pool 360° ({analytics?.talent_pool.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('bmw')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors',
                    detailTab === 'bmw'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Serapan BMW per Jurusan &amp; Funnel
                </button>
              </div>

              {detailTab === 'talent' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: 'Semua' },
                      { id: 'TIER_A', label: `Tier A (${analytics?.summary.TIER_A ?? 0})` },
                      { id: 'TIER_B', label: `Tier B (${analytics?.summary.TIER_B ?? 0})` },
                      { id: 'TIER_C', label: `Tier C (${analytics?.summary.TIER_C ?? 0})` },
                      { id: 'BK_PENDAMPINGAN', label: 'Pendampingan BK' },
                      { id: 'KARIR', label: 'Konseling Karir' },
                    ] as Array<{ id: TalentFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTierFilter(f.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                        tierFilter === f.id
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari siswa / mitra..."
                      className="w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-7 pr-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {detailTab === 'talent' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Kandidat &amp; Kelas</th>
                      <th className="py-2 px-2">Skor &amp; Tier</th>
                      <th className="py-2 px-2">KBM</th>
                      <th className="py-2 px-2">PKL</th>
                      <th className="py-2 px-2">Taruna</th>
                      <th className="py-2 px-2">Rapor</th>
                      <th className="py-2 px-2">Disiplin &amp; BK</th>
                      <th className="py-2 pl-2">Rekomendasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTalent.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400">
                          Tidak ada kandidat kelas akhir yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      filteredTalent.slice(0, 40).map((s) => (
                        <tr key={s.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2 pr-3">
                            <p className="font-bold text-slate-800 dark:text-slate-100">{s.nama_siswa}</p>
                            <p className="text-[10.5px] text-slate-400">
                              {s.kelas_nama} &bull; {s.jurusan_nama}
                              {s.mitra_pkl ? ` • PKL: ${s.mitra_pkl}` : ''}
                            </p>
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-black text-slate-800 dark:text-slate-100">
                                {s.readiness_score}
                              </span>
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded text-[10px] font-black',
                                  s.tier === 'TIER_A'
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                    : s.tier === 'TIER_B'
                                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                )}
                              >
                                {s.tier.replace('_', ' ')}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-2 font-bold">
                            {s.kbm_hadir_pct != null ? `${s.kbm_hadir_pct}%` : '—'}
                          </td>
                          <td className="py-2 px-2 font-bold">
                            {s.nilai_pkl != null ? s.nilai_pkl : '—'}
                          </td>
                          <td className="py-2 px-2 font-bold">
                            {s.nilai_ketarunaan != null ? s.nilai_ketarunaan : '—'}
                          </td>
                          <td className="py-2 px-2 font-bold">
                            {s.avg_rapor != null ? s.avg_rapor : '—'}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex flex-wrap items-center gap-1">
                              {s.pelanggaran_poin > 0 ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                  <ShieldAlert className="w-2.5 h-2.5" />
                                  {s.pelanggaran_poin} pt
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  0 pt
                                </span>
                              )}
                              {s.bk_status === 'PENDAMPINGAN' ? (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded bg-rose-100 dark:bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300"
                                  title="Siswa sedang dalam pendampingan BK aktif. Koordinasikan dengan Guru BK sebelum rekomendasi."
                                >
                                  <HeartHandshake className="w-2.5 h-2.5" />
                                  Pendampingan BK
                                </span>
                              ) : (
                                <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                  BK Clear
                                </span>
                              )}
                              {s.has_career_counseling && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-indigo-100 dark:bg-indigo-950/70 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  <Compass className="w-2.5 h-2.5" />
                                  Karir
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 pl-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {s.recommendation_note}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-2.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Serapan Alumni (BMW) per Jurusan
                  </p>
                  {(analytics?.bmw.by_jurusan || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">Belum ada data Tracer Study alumni.</p>
                  ) : (
                    (analytics?.bmw.by_jurusan || []).map((j) => (
                      <div key={j.jurusan_id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-200">{j.jurusan_nama}</span>
                          <span className="text-[11px] font-bold">
                            <span className="text-emerald-600">{j.absorbed_pct}% Terserap</span>
                            <span className="text-slate-300 mx-1.5">|</span>
                            <span className="text-slate-500">
                              K:{j.bekerja} · C:{j.kuliah} · W:{j.wirausaha} · B:{j.belum}
                            </span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, j.absorbed_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="lg:col-span-5 space-y-2.5 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-3 lg:pt-0 lg:pl-5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-500" />
                    Tahapan Funnel Rekrutmen
                  </p>
                  {[
                    { label: 'Lamaran Masuk (Terkirim)', value: analytics?.funnel.terkirim ?? 0, color: 'bg-slate-500' },
                    { label: 'Seleksi Berkas', value: analytics?.funnel.seleksi ?? 0, color: 'bg-blue-500' },
                    { label: 'Tes & Interview', value: analytics?.funnel.interview ?? 0, color: 'bg-amber-500' },
                    { label: 'Diterima Kerja', value: analytics?.funnel.diterima ?? 0, color: 'bg-emerald-500' },
                    { label: 'Belum Lolos / Ditolak', value: analytics?.funnel.ditolak ?? 0, color: 'bg-rose-500' },
                  ].map((step) => {
                    const total = Math.max(1, analytics?.funnel.total || 0);
                    const pct = Math.round((step.value / total) * 100);
                    return (
                      <div key={step.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{step.label}</span>
                          <span className="font-black text-slate-800 dark:text-slate-100">
                            {step.value} <span className="text-[10px] font-normal text-slate-400">({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={cn('h-full rounded-full', step.color)} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
});

BkkHolisticTalentTab.displayName = 'BkkHolisticTalentTab';
