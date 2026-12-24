import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Clock,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Shield,
  Award,
  TrendingUp,
  Layers,
  Newspaper,
  ChevronRight,
  Calendar,
  Camera,
  Loader2,
} from 'lucide-react';
import type { PublicEskulDetail, PembiasaanRange } from '@/api/public-portal.api';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';
import { buildPublicPortalPath } from '@/utils/publicPortalUrl';

export interface PembiasaanAnalyticsViewProps {
  tenantSlug: string;
  detail: PublicEskulDetail;
  activeRange?: PembiasaanRange;
  activeMonth?: string | null;
  isFetching?: boolean;
  onChangeRange?: (range: PembiasaanRange) => void;
  onChangeMonth?: (month: string) => void;
  hideLayout?: boolean;
  isModal?: boolean;
  onBack?: () => void;
  onSelectArticle?: (articleSlug: string) => void;
}

/**
 * Komponen Reusable Ringkasan Analitik khusus Kegiatan Pembiasaan (Ketarunaan, Apel Pagi, Dhuha, Literasi, dll.)
 * Dipecah spesifik per jenis kegiatan, tanpa daftar anggota klub / pengurus ekskul (karena melibatkan seluruh siswa).
 */
export const PembiasaanAnalyticsView: React.FC<PembiasaanAnalyticsViewProps> = React.memo(
  ({
    tenantSlug,
    detail,
    activeRange = 'semester',
    activeMonth = null,
    isFetching = false,
    onChangeRange,
    onChangeMonth,
    hideLayout = false,
    isModal = false,
    onBack,
    onSelectArticle,
  }) => {
    const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
    const { eskul, jadwal, pembiasaan_analytics: analytics, jurnal_list, articles } = detail;

    const totalSesi = analytics?.total_sesi ?? 0;
    const totalRecord = analytics?.total_record ?? 0;
    const kehadiranPct = analytics?.kehadiran_pct ?? 0;
    const totalKelas = analytics?.total_kelas_terlibat ?? 0;
    const siblings = analytics?.sibling_pembiasaan ?? [];
    const pillars = analytics?.ketarunaan_pillars ?? null;
    const availableMonths = analytics?.available_months ?? [];
    const currentRange: PembiasaanRange = analytics?.active_range || activeRange;
    const currentMonthValue = activeMonth || analytics?.active_month || availableMonths[0]?.value || '';
    const periodLabel = analytics?.period_label || 'Semester Berjalan';

    const hadirPct = totalRecord > 0 ? Math.round(((analytics?.hadir_count || 0) / totalRecord) * 100) : 0;
    const sakitPct = totalRecord > 0 ? Math.round(((analytics?.sakit_count || 0) / totalRecord) * 100) : 0;
    const izinPct = totalRecord > 0 ? Math.round(((analytics?.izin_count || 0) / totalRecord) * 100) : 0;
    const alpaPct = totalRecord > 0 ? Math.max(0, 100 - hadirPct - sakitPct - izinPct) : 0;

    return (
      <div className={cn('space-y-6 sm:space-y-7 overflow-x-hidden', isModal && 'p-2 sm:p-4', hideLayout && 'space-y-5')}>
        {/* 1. Toolbar Atas: Switcher Jenis Pembiasaan + Filter Rentang Periode (Bulan | Semester | Tahun) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {siblings.length > 1 ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Jenis Pembiasaan:
              </span>
              {siblings.map((sib) => {
                const isActive = sib.id === eskul.id;
                return (
                  <Link
                    key={sib.id}
                    to={buildPublicPortalPath(tenantSlug, `/eskul/${encodeURIComponent(sib.slug)}`)}
                    className={cn(
                      'min-h-[36px] inline-flex items-center px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap shrink-0',
                      isActive
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:text-amber-700'
                    )}
                  >
                    {sib.nama}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div />
          )}

          {/* Switcher Periode: Per Bulan | 1 Semester | 1 Tahun */}
          {onChangeRange && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                role="group"
                aria-label="Filter rentang periode analitik pembiasaan"
                className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
              >
                {(
                  [
                    { key: 'month', label: 'Per Bulan' },
                    { key: 'semester', label: '1 Semester' },
                    { key: 'year', label: '1 Tahun' },
                  ] as Array<{ key: PembiasaanRange; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={currentRange === opt.key}
                    onClick={() => onChangeRange(opt.key)}
                    className={cn(
                      'min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer',
                      currentRange === opt.key
                        ? 'bg-slate-900 dark:bg-amber-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {currentRange === 'month' && availableMonths.length > 0 && onChangeMonth && (
                <select
                  aria-label="Pilih bulan pembiasaan"
                  value={currentMonthValue}
                  onChange={(e) => onChangeMonth(e.target.value)}
                  className="min-h-[42px] px-3 py-1.5 rounded-2xl text-xs font-bold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-2xs focus:outline-none focus:border-amber-500"
                >
                  {availableMonths.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}

              {isFetching && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                </span>
              )}
            </div>
          )}
        </div>

        {/* 2. Hero Analitik Pembiasaan (High-Contrast Dark Slate + Amber Accent) */}
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-amber-500" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full blur-3xl opacity-25 bg-amber-500"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0 shadow-md">
                <Sparkles className="w-8 h-8 text-amber-300" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  {onBack && !hideLayout && (
                    <button
                      type="button"
                      onClick={onBack}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-bold transition cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      Portal Sekolah
                    </button>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/25 text-amber-200 text-[11px] font-extrabold uppercase tracking-wider">
                    Ringkasan Analitik Pembiasaan
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px] font-semibold">
                    <Calendar className="w-3 h-3 text-amber-300" />
                    {periodLabel}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight text-white">
                  {eskul.nama}
                </h1>
                <p className="text-xs text-slate-300 max-w-xl">
                  Rekapitulasi analitik partisipasi &amp; kehadiran seluruh peserta didik untuk kegiatan pembiasaan{' '}
                  <strong className="text-white">{eskul.nama}</strong>.
                </p>

                {jadwal.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {jadwal.map((j, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 border border-white/15 text-[11px] font-semibold text-slate-200"
                      >
                        <Clock className="w-3.5 h-3.5 text-amber-300" />
                        <span>
                          {j.hari.length > 0 ? j.hari.join(', ') : 'Rutin'}
                          {j.waktu_mulai ? ` • ${j.waktu_mulai}${j.waktu_selesai ? `–${j.waktu_selesai}` : ''} WIB` : ''}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 4 KPI Analitik */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              {[
                { label: 'Indeks Hadir', val: totalRecord > 0 ? `${kehadiranPct}%` : '—' },
                { label: 'Sesi Tercatat', val: totalSesi.toLocaleString('id-ID') },
                { label: 'Kelas Terlibat', val: totalKelas.toLocaleString('id-ID') },
                { label: 'Total Presensi', val: totalRecord.toLocaleString('id-ID') },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="px-3.5 py-2.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 text-center"
                >
                  <div className="text-xl sm:text-2xl font-black leading-none text-white">{kpi.val}</div>
                  <div className="text-[10px] font-semibold text-slate-300 mt-1">{kpi.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Analitik 4 Pilar Ketarunaan (Khusus jika kegiatan terkait Ketarunaan & ada data riil) */}
        {pillars && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-600">
                  <Shield className="w-3.5 h-3.5" />
                  4 Pilar Pembinaan Ketarunaan
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  Rata-rata Indeks Pembinaan Taruna ({pillars.total_dinilai.toLocaleString('id-ID')} Siswa Dinilai)
                </h2>
              </div>
              <div className="px-3.5 py-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2 w-fit">
                <span className="text-lg font-black text-rose-700 dark:text-rose-300 leading-none">
                  {pillars.avg_akhir}
                </span>
                <span className="text-[10px] font-bold text-rose-800 dark:text-rose-200 leading-tight">
                  Skor Akhir<br />Rata-rata
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Kesamaptaan (Fisik)', val: pillars.avg_samapta, color: 'bg-rose-500' },
                { label: 'Peraturan Baris-Berbaris (PBB)', val: pillars.avg_pbb, color: 'bg-amber-500' },
                { label: 'Kedisiplinan', val: pillars.avg_disiplin, color: 'bg-blue-500' },
                { label: 'Mental & Karakter', val: pillars.avg_mental, color: 'bg-emerald-500' },
              ].map((p) => (
                <div
                  key={p.label}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2"
                >
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 line-clamp-1">{p.label}</div>
                  <div className="text-2xl font-black text-slate-900 dark:text-white">{p.val}</div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full', p.color)}
                      style={{ width: `${Math.min(100, Math.max(0, p.val))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Sebaran Predikat Ketarunaan */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {[
                { label: 'Predikat A (Sangat Baik)', val: pillars.predikat_pct.A, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                { label: 'Predikat B (Baik)', val: pillars.predikat_pct.B, cls: 'bg-blue-50 text-blue-700 border-blue-200' },
                { label: 'Predikat C (Cukup)', val: pillars.predikat_pct.C, cls: 'bg-amber-50 text-amber-700 border-amber-200' },
                { label: 'Predikat D (Pembinaan)', val: pillars.predikat_pct.D, cls: 'bg-rose-50 text-rose-700 border-rose-200' },
              ].map((pr) => (
                <div key={pr.label} className={cn('px-3 py-2.5 rounded-xl border flex items-center justify-between text-xs font-bold', pr.cls)}>
                  <span className="truncate">{pr.label}</span>
                  <span className="font-black">{pr.val}%</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4. Analitik Kehadiran & Tren Pelaksanaan */}
        {totalRecord > 0 ? (
          <>
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Komposisi Status Presensi */}
              <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Komposisi Kehadiran
                  </h3>
                  <span className="text-xs font-extrabold text-emerald-600">{kehadiranPct}% Hadir</span>
                </div>

                <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div className="h-full bg-emerald-500" style={{ width: `${hadirPct}%` }} />
                  <div className="h-full bg-sky-500" style={{ width: `${sakitPct}%` }} />
                  <div className="h-full bg-amber-500" style={{ width: `${izinPct}%` }} />
                  <div className="h-full bg-rose-500" style={{ width: `${alpaPct}%` }} />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Hadir', count: analytics?.hadir_count || 0, pct: hadirPct, dot: 'bg-emerald-500' },
                    { label: 'Sakit', count: analytics?.sakit_count || 0, pct: sakitPct, dot: 'bg-sky-500' },
                    { label: 'Izin', count: analytics?.izin_count || 0, pct: izinPct, dot: 'bg-amber-500' },
                    { label: 'Tanpa Ket.', count: analytics?.alpa_count || 0, pct: alpaPct, dot: 'bg-rose-500' },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <span className={cn('w-2.5 h-2.5 rounded-full shrink-0', s.dot)} />
                        <div>
                          <div className="text-[10px] font-bold text-slate-500 uppercase">{s.label}</div>
                          <div className="text-sm font-black text-slate-900 dark:text-white">
                            {s.count.toLocaleString('id-ID')}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">{s.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tren Partisipasi 14 Hari Pelaksanaan Terakhir (CSS Lightweight Bars — CWV Optimal) */}
              <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-amber-600" />
                    Tren Kehadiran (14 Pelaksanaan Terakhir)
                  </h3>
                  <span className="text-[11px] font-semibold text-slate-400">Persentase Hadir</span>
                </div>

                {analytics && analytics.trend_harian.length > 0 ? (
                  <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5 items-end h-40 pt-4">
                    {analytics.trend_harian.map((d) => (
                      <div key={d.tanggal} className="flex flex-col items-center justify-end h-full gap-1 group">
                        <span className="text-[9px] font-extrabold text-slate-600 dark:text-slate-300">
                          {d.kehadiran_pct}%
                        </span>
                        <div className="w-full flex-1 flex items-end bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden">
                          <div
                            title={`${d.label}: ${d.hadir}/${d.total} hadir (${d.kehadiran_pct}%)`}
                            className="w-full rounded-t-lg bg-gradient-to-t from-amber-500 to-emerald-500 transition-all duration-500"
                            style={{ height: `${Math.max(8, d.kehadiran_pct)}%` }}
                          />
                        </div>
                        <span className="text-[9px] font-semibold text-slate-400 truncate max-w-full">
                          {d.label}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-10 text-center text-xs text-slate-400">Belum ada tren harian tercatat.</div>
                )}
              </div>
            </section>

            {/* Sebaran per Tingkat & Top Kelas Partisipatif */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {analytics && analytics.sebaran_tingkat.length > 0 && (
                <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-blue-600" />
                    Partisipasi per Tingkat
                  </h3>
                  <div className="space-y-3">
                    {analytics.sebaran_tingkat.map((t) => (
                      <div
                        key={t.tingkat}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold text-slate-900 dark:text-white">{t.label}</span>
                          <span className="font-black text-emerald-600">{t.kehadiran_pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${t.kehadiran_pct}%` }}
                          />
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {t.hadir.toLocaleString('id-ID')} hadir dari {t.total.toLocaleString('id-ID')} presensi
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {analytics && analytics.top_kelas.length > 0 && (
                <div
                  className={cn(
                    'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5',
                    analytics.sebaran_tingkat.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                  )}
                >
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-500" />
                    Kelas Paling Partisipatif
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {analytics.top_kelas.map((k, idx) => (
                      <div
                        key={k.nama_kelas}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              {k.nama_kelas}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {k.hadir}/{k.total} hadir
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-black shrink-0">
                          {k.kehadiran_pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          !pillars && (
            <section className="rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
              <BarChart3 className="w-9 h-9 text-amber-500 mx-auto" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Analitik Pelaksanaan {eskul.nama}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Sesi presensi kegiatan pembiasaan <strong>{eskul.nama}</strong> pada tahun pelajaran berjalan belum tercatat.
              </p>
            </section>
          )
        )}

        {/* 5. Dokumentasi Jurnal Kegiatan (jika ada) */}
        {jurnal_list.length > 0 && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600" />
              Dokumentasi Pelaksanaan Terbaru ({jurnal_list.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {jurnal_list.slice(0, 6).map((j) => (
                <div
                  key={j.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-2"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-amber-700 inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {j.tanggal
                        ? new Date(j.tanggal).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : '-'}
                    </span>
                    {j.jumlah_hadir > 0 && (
                      <span className="font-bold text-emerald-700">{j.jumlah_hadir} hadir</span>
                    )}
                  </div>
                  <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">{j.materi}</h4>
                  {j.foto_urls.length > 0 && !brokenImages[`pj-${j.id}`] && (
                    <img
                      src={resolveProfilePhotoUrl(j.foto_urls[0])}
                      alt={j.materi}
                      loading="lazy"
                      decoding="async"
                      onError={() => setBrokenImages((prev) => ({ ...prev, [`pj-${j.id}`]: true }))}
                      className="w-full h-28 rounded-xl object-cover border border-slate-200"
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 6. Berita Terkait */}
        {articles.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-blue-600" />
              Warta &amp; Dokumentasi {eskul.nama}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {articles.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => onSelectArticle?.(art.slug)}
                  className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden hover:border-amber-400 hover:shadow-md transition cursor-pointer flex flex-col"
                >
                  {art.cover_image && !brokenImages[`pa-${art.id}`] && (
                    <img
                      src={resolveProfilePhotoUrl(art.cover_image)}
                      alt={art.title}
                      loading="lazy"
                      decoding="async"
                      onError={() => setBrokenImages((prev) => ({ ...prev, [`pa-${art.id}`]: true }))}
                      className="w-full h-36 object-cover"
                    />
                  )}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-amber-600">{art.category}</span>
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white line-clamp-2 mt-0.5">
                        {art.title}
                      </h4>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                      Baca Selengkapnya <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }
);

PembiasaanAnalyticsView.displayName = 'PembiasaanAnalyticsView';
