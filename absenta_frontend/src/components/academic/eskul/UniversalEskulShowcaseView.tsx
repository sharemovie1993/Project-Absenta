import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Clock,
  Calendar,
  Trophy,
  ClipboardCheck,
  BookOpen,
  Sparkles,
  Search,
  AlertCircle,
  ArrowLeft,
  UserCheck,
  Award,
  MapPin,
  Newspaper,
  ChevronRight,
  ChevronDown,
  Lock,
  CheckCircle2,
  Camera,
} from 'lucide-react';
import { publicPortalApi, type PembiasaanRange } from '@/api/public-portal.api';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';
import { buildPublicPortalPath } from '@/utils/publicPortalUrl';
import { PembiasaanAnalyticsView } from './PembiasaanAnalyticsView';

export interface UniversalEskulShowcaseViewProps {
  tenantSlug: string;
  eskulKey: string;
  hideLayout?: boolean;
  isModal?: boolean;
  onBack?: () => void;
  onSelectArticle?: (articleSlug: string) => void;
}

const MEMBER_PAGE_SIZE = 16;

function getInitials(name: string): string {
  return (name || 'EK')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

/**
 * Universal Role-Ready View (DRY) untuk Showcase Ekstrakurikuler & Pembiasaan.
 * Dapat dipanggil oleh:
 * 1. Halaman Publik Portal Sekolah (/portal/:tenantSlug/eskul/:eskulKey)
 * 2. Tab / Modal di Dashboard Pembina Ekskul, Kesiswaan, & Kepsek (hideLayout={true} / isModal={true})
 */
export const UniversalEskulShowcaseView: React.FC<UniversalEskulShowcaseViewProps> = React.memo(
  ({ tenantSlug, eskulKey, hideLayout = false, isModal = false, onBack, onSelectArticle }) => {
    const [activeTingkat, setActiveTingkat] = useState<number | 'ALL'>('ALL');
    const [memberSearch, setMemberSearch] = useState('');
    const [visibleMembers, setVisibleMembers] = useState(MEMBER_PAGE_SIZE);
    const [prokerStatus, setProkerStatus] = useState<'ALL' | 'TERLAKSANA' | 'BERJALAN' | 'RENCANA'>('ALL');
    const [pembiasaanRange, setPembiasaanRange] = useState<PembiasaanRange>('semester');
    const [pembiasaanMonth, setPembiasaanMonth] = useState<string | null>(null);
    const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

    const {
      data: detail,
      isLoading: loading,
      isFetching,
      error: queryError,
    } = useQuery({
      queryKey: ['public-eskul-detail', tenantSlug, eskulKey, pembiasaanRange, pembiasaanMonth],
      queryFn: async () => {
        const res = await publicPortalApi.getEskulDetail(tenantSlug, eskulKey, {
          range: pembiasaanRange,
          month: pembiasaanRange === 'month' ? pembiasaanMonth : null,
        });
        if (!res.success || !res.data) {
          throw new Error('Data ekstrakurikuler tidak ditemukan.');
        }
        return res.data;
      },
      enabled: Boolean(tenantSlug && eskulKey),
      placeholderData: (prev) => prev,
      staleTime: 3 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    });

    const error = queryError instanceof Error ? queryError.message : null;

    const filteredMembers = useMemo(() => {
      if (!detail) return [];
      const q = memberSearch.trim().toLowerCase();
      return detail.members.filter((m) => {
        if (activeTingkat !== 'ALL' && m.tingkat !== activeTingkat) return false;
        if (q) {
          const hay = `${m.nama} ${m.kelas || ''} ${m.jurusan || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }, [detail, activeTingkat, memberSearch]);

    const visibleMemberList = useMemo(
      () => filteredMembers.slice(0, visibleMembers),
      [filteredMembers, visibleMembers]
    );

    const filteredProker = useMemo(() => {
      if (!detail) return [];
      if (prokerStatus === 'ALL') return detail.proker_list;
      return detail.proker_list.filter((p) => p.status === prokerStatus);
    }, [detail, prokerStatus]);

    if (loading) {
      return (
        <div className={cn('space-y-6 animate-pulse', isModal && 'p-2 sm:p-4')} aria-busy="true">
          {/* Pre-Allocated Hero Skeleton (CLS ~0.00) */}
          <div className="min-h-[168px] rounded-3xl bg-slate-200 dark:bg-slate-800 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3">
              <div className="h-4 w-36 rounded-full bg-slate-300 dark:bg-slate-700" />
              <div className="h-7 w-64 rounded-xl bg-slate-300 dark:bg-slate-700" />
              <div className="h-4 w-48 rounded-lg bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full lg:w-auto">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 sm:w-24 rounded-2xl bg-slate-300 dark:bg-slate-700" />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 h-36 rounded-3xl bg-slate-200 dark:bg-slate-800" />
            <div className="lg:col-span-7 h-36 rounded-3xl bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="min-h-[260px] rounded-3xl bg-slate-200/80 dark:bg-slate-800/80" />
        </div>
      );
    }

    if (error || !detail) {
      return (
        <div className="max-w-lg mx-auto my-12 p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Ekstrakurikuler Tidak Ditemukan</h3>
          <p className="text-xs text-slate-500">{error || 'Unit kegiatan belum tersedia atau tidak aktif.'}</p>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Kembali
            </button>
          )}
        </div>
      );
    }

    // Program berjenis PEMBIASAAN (Ketarunaan, Apel Pagi, Sholat Dhuha, Literasi, dll.)
    // menggunakan tampilan Ringkasan Analitik khusus per jenis kegiatan (tanpa daftar anggota klub).
    if (String(detail.eskul.tipe || '').toUpperCase() === 'PEMBIASAAN') {
      return (
        <PembiasaanAnalyticsView
          tenantSlug={tenantSlug}
          detail={detail}
          activeRange={pembiasaanRange}
          activeMonth={pembiasaanMonth}
          isFetching={isFetching}
          onChangeRange={(r) => {
            setPembiasaanRange(r);
            if (r !== 'month') setPembiasaanMonth(null);
          }}
          onChangeMonth={(m) => {
            setPembiasaanRange('month');
            setPembiasaanMonth(m);
          }}
          hideLayout={hideLayout}
          isModal={isModal}
          onBack={onBack}
          onSelectArticle={onSelectArticle}
        />
      );
    }

    const {
      eskul,
      jadwal,
      summary,
      sebaran_tingkat,
      sebaran_jurusan,
      pembina,
      pengurus_siswa,
      members,
      proker_list,
      jurnal_list,
      predikat_pct,
      prestasi,
      articles,
    } = detail;

    const isPembiasaan = eskul.tipe === 'PEMBIASAAN';
    const accent = isPembiasaan ? '#D97706' : '#059669';
    const lakiPct =
      summary.total_anggota > 0 ? Math.round((summary.anggota_laki / summary.total_anggota) * 100) : 0;
    const perempuanPct = summary.total_anggota > 0 ? Math.max(0, 100 - lakiPct) : 0;
    const prokerDonePct =
      summary.proker_total > 0 ? Math.round((summary.proker_terlaksana / summary.proker_total) * 100) : 0;

    return (
      <div className={cn('space-y-6 sm:space-y-8 overflow-x-hidden', isModal && 'p-2 sm:p-4', hideLayout && 'space-y-6')}>
        {/* 1. Hero Profil Ekskul (Always High-Contrast Dark Slate) */}
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
          <div style={{ backgroundColor: accent }} className="absolute top-0 left-0 right-0 h-1.5" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full blur-3xl opacity-25"
            style={{ backgroundColor: accent }}
          />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div
                style={eskul.logo_url ? undefined : { backgroundColor: `${accent}33`, borderColor: `${accent}66` }}
                className={cn(
                  'w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border flex items-center justify-center shrink-0 shadow-md overflow-hidden',
                  eskul.logo_url && 'bg-white border-white/80 p-1.5'
                )}
              >
                {eskul.logo_url ? (
                  <img
                    src={resolveProfilePhotoUrl(eskul.logo_url)}
                    alt={`Logo ${eskul.nama}`}
                    className="w-full h-full object-contain"
                  />
                ) : isPembiasaan ? (
                  <Sparkles className="w-8 h-8 text-amber-300" />
                ) : (
                  <Trophy className="w-8 h-8 text-emerald-300" />
                )}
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
                  <span
                    className={cn(
                      'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider',
                      isPembiasaan ? 'bg-amber-500/25 text-amber-200' : 'bg-emerald-500/25 text-emerald-200'
                    )}
                  >
                    {isPembiasaan ? 'Pembiasaan Karakter' : 'Ekstrakurikuler'}
                  </span>
                  {eskul.jurusan && (
                    <Link
                      to={buildPublicPortalPath(
                        tenantSlug,
                        `/jurusan/${encodeURIComponent(
                          eskul.jurusan.kode || eskul.jurusan.singkatan || eskul.jurusan.id
                        )}`
                      )}
                      className="px-2.5 py-0.5 rounded-full bg-blue-500/25 hover:bg-blue-500/40 text-blue-200 text-[11px] font-bold transition"
                    >
                      Binaan {eskul.jurusan.kode || eskul.jurusan.nama} &rarr;
                    </Link>
                  )}
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
                      eskul.is_registration_locked
                        ? 'bg-slate-700/80 text-slate-300'
                        : 'bg-emerald-500/20 text-emerald-200'
                    )}
                  >
                    {eskul.is_registration_locked ? (
                      <>
                        <Lock className="w-3 h-3" /> Pendaftaran Ditutup
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Pendaftaran Terbuka
                      </>
                    )}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight text-white">
                  {eskul.nama}
                </h1>

                {jadwal.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {jadwal.map((j, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 border border-white/15 text-[11px] font-semibold text-slate-200"
                      >
                        <Clock className="w-3.5 h-3.5 text-emerald-300" />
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

            {/* 4 KPI */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              {[
                { label: 'Anggota Aktif', val: summary.total_anggota.toLocaleString('id-ID') },
                { label: 'Jurnal Latihan', val: summary.total_pertemuan.toLocaleString('id-ID') },
                {
                  label: 'Proker Selesai',
                  val: summary.proker_total > 0 ? `${prokerDonePct}%` : '—',
                },
                { label: 'Prestasi', val: summary.total_prestasi.toLocaleString('id-ID') },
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

        {/* 1b. Analitik Demografi Anggota (L/P, Sebaran Tingkat & Asal Jurusan) */}
        {summary.total_anggota > 0 && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Komposisi L / P */}
            <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Analitik Keanggotaan
                  </span>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Komposisi Anggota Laki-laki &amp; Perempuan
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  {summary.total_anggota} Anggota
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    className="h-full bg-sky-500 transition-all duration-500"
                    style={{ width: `${lakiPct}%` }}
                  />
                  <div
                    className="h-full bg-rose-500 transition-all duration-500"
                    style={{ width: `${perempuanPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
                      <div>
                        <div className="text-[10px] font-bold text-sky-700 dark:text-sky-300 uppercase">Laki-laki</div>
                        <div className="text-base font-black text-slate-900 dark:text-white leading-tight">
                          {summary.anggota_laki}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-sky-700 dark:text-sky-300">{lakiPct}%</span>
                  </div>

                  <div className="p-3 rounded-2xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/60 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                      <div>
                        <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300 uppercase">Perempuan</div>
                        <div className="text-base font-black text-slate-900 dark:text-white leading-tight">
                          {summary.anggota_perempuan}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-rose-700 dark:text-rose-300">{perempuanPct}%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Sebaran Tingkat & Asal Jurusan */}
            <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 shadow-2xs">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Distribusi Anggota Aktif
                </span>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Sebaran per Tingkat &amp; Asal Jurusan
                </h2>
              </div>

              {sebaran_tingkat.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {sebaran_tingkat.map((tb) => {
                    const pct = summary.total_anggota > 0 ? Math.round((tb.total / summary.total_anggota) * 100) : 0;
                    return (
                      <div
                        key={tb.tingkat}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">{tb.label}</span>
                          <span className="text-[11px] font-bold text-slate-500">{pct}%</span>
                        </div>
                        <div className="text-xl font-black text-slate-900 dark:text-white">{tb.total}</div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: accent }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-semibold">
                          <span className="text-sky-600">L: {tb.laki}</span>
                          <span className="text-rose-600">P: {tb.perempuan}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {sebaran_jurusan.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {sebaran_jurusan.map((j) => (
                    <span
                      key={j.nama}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {j.kode || j.nama}: <strong>{j.total}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* 2. Pembina & Struktur Kepengurusan Siswa */}
        {(pembina.length > 0 || pengurus_siswa.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {pembina.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5',
                  pengurus_siswa.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-600" />
                  Pembina &amp; Pelatih ({pembina.length})
                </h3>
                <div className="space-y-2.5">
                  {pembina.map((p, idx) => (
                    <div
                      key={`${p.nama}-${idx}`}
                      className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70"
                    >
                      {p.foto && !brokenImages[`pb-${idx}`] ? (
                        <img
                          src={resolveProfilePhotoUrl(p.foto)}
                          alt={p.nama}
                          loading="lazy"
                          decoding="async"
                          onError={() => setBrokenImages((prev) => ({ ...prev, [`pb-${idx}`]: true }))}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                          {getInitials(p.nama)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{p.nama}</div>
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                          {p.jabatan}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pengurus_siswa.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5',
                  pembina.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-blue-600" />
                  Struktur Pengurus Inti Siswa ({pengurus_siswa.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {pengurus_siswa.map((pg, idx) => (
                    <div
                      key={`${pg.jabatan}-${pg.nama}-${idx}`}
                      className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60"
                    >
                      {pg.foto && !brokenImages[`pg-${idx}`] ? (
                        <img
                          src={resolveProfilePhotoUrl(pg.foto)}
                          alt={pg.nama}
                          loading="lazy"
                          decoding="async"
                          onError={() => setBrokenImages((prev) => ({ ...prev, [`pg-${idx}`]: true }))}
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                          {getInitials(pg.nama)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400 truncate">
                          {pg.jabatan}
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{pg.nama}</div>
                        {pg.kelas && <div className="text-[10px] text-slate-500 truncate">{pg.kelas}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 3. Formasi & Galeri Anggota Ekskul */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                <Users className="w-3.5 h-3.5" />
                Formasi Anggota Aktif
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Daftar Anggota {eskul.nama} ({members.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sebaran_tingkat.length > 1 && (
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTingkat('ALL');
                      setVisibleMembers(MEMBER_PAGE_SIZE);
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer',
                      activeTingkat === 'ALL'
                        ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    )}
                  >
                    Semua
                  </button>
                  {sebaran_tingkat.map((t) => (
                    <button
                      key={t.tingkat}
                      type="button"
                      onClick={() => {
                        setActiveTingkat(t.tingkat);
                        setVisibleMembers(MEMBER_PAGE_SIZE);
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer',
                        activeTingkat === t.tingkat
                          ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Cari anggota ekskul"
                  value={memberSearch}
                  onChange={(e) => {
                    setMemberSearch(e.target.value);
                    setVisibleMembers(MEMBER_PAGE_SIZE);
                  }}
                  placeholder="Cari nama / kelas..."
                  className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {visibleMemberList.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
              {members.length === 0
                ? 'Belum ada anggota terdaftar untuk periode berjalan.'
                : 'Tidak ada anggota yang cocok dengan filter pencarian.'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {visibleMemberList.map((m) => {
                  const jk = String(m.jenis_kelamin || '').trim().toUpperCase();
                  const isFemale = jk === 'P' || jk.startsWith('PEREMPUAN');
                  const photoUrl = m.foto && !brokenImages[`m-${m.id}`] ? resolveProfilePhotoUrl(m.foto) : '';

                  return (
                    <div
                      key={m.id}
                      className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex flex-col items-center text-center gap-2 hover:border-emerald-400 transition"
                    >
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={m.nama}
                          loading="lazy"
                          decoding="async"
                          onError={() => setBrokenImages((prev) => ({ ...prev, [`m-${m.id}`]: true }))}
                          className="w-12 h-12 rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-xs"
                        />
                      ) : (
                        <div
                          className={cn(
                            'w-12 h-12 rounded-full flex items-center justify-center text-xs font-extrabold border-2 shadow-xs',
                            isFemale
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-sky-50 text-sky-700 border-sky-200'
                          )}
                        >
                          {getInitials(m.nama)}
                        </div>
                      )}
                      <div className="min-w-0 w-full">
                        <div
                          title={m.nama}
                          className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug"
                        >
                          {m.nama}
                        </div>
                        {m.kelas && (
                          <div className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">{m.kelas}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredMembers.length > visibleMembers && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setVisibleMembers((prev) => prev + MEMBER_PAGE_SIZE)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    <span>Tampilkan Lebih Banyak ({filteredMembers.length - visibleMembers} tersisa)</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* 4. Program Kerja (Proker) & Jurnal Dokumentasi Latihan */}
        {(proker_list.length > 0 || jurnal_list.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {proker_list.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4',
                  jurnal_list.length > 0 ? 'lg:col-span-6' : 'lg:col-span-12'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-amber-600" />
                    Program Kerja ({proker_list.length})
                  </h3>
                  <div className="flex items-center gap-1 flex-wrap">
                    {(['ALL', 'TERLAKSANA', 'BERJALAN', 'RENCANA'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setProkerStatus(st)}
                        className={cn(
                          'px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer border',
                          prokerStatus === st
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        )}
                      >
                        {st === 'ALL' ? 'Semua' : st}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                  {filteredProker.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase',
                            p.status === 'TERLAKSANA'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.status === 'BERJALAN'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-amber-100 text-amber-800'
                          )}
                        >
                          {p.status}
                        </span>
                        {p.tanggal_mulai && (
                          <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(p.tanggal_mulai).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">{p.judul}</h4>
                      {p.deskripsi && <p className="text-[11px] text-slate-500 line-clamp-2">{p.deskripsi}</p>}
                      {p.lokasi && (
                        <div className="text-[10px] text-slate-400 flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          <span>{p.lokasi}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {jurnal_list.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4',
                  proker_list.length > 0 ? 'lg:col-span-6' : 'lg:col-span-12'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Camera className="w-4 h-4 text-blue-600" />
                    Jurnal &amp; Dokumentasi Latihan ({jurnal_list.length})
                  </h3>
                  {summary.avg_hadir !== null && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-[10px] font-bold">
                      Rata-rata {summary.avg_hadir} hadir/sesi
                    </span>
                  )}
                </div>

                <div className="space-y-3 max-h-[440px] overflow-y-auto pr-1">
                  {jurnal_list.slice(0, 10).map((j) => (
                    <div
                      key={j.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-blue-600 inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {j.tanggal
                            ? new Date(j.tanggal).toLocaleDateString('id-ID', {
                                weekday: 'short',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '-'}
                        </span>
                        {j.jumlah_hadir > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            {j.jumlah_hadir} hadir
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">{j.materi}</h4>
                      {j.ringkasan && <p className="text-[11px] text-slate-500 line-clamp-2">{j.ringkasan}</p>}
                      {j.foto_urls.length > 0 && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1">
                          {j.foto_urls.slice(0, 3).map((url, idx) =>
                            !brokenImages[`j-${j.id}-${idx}`] ? (
                              <img
                                key={idx}
                                src={resolveProfilePhotoUrl(url)}
                                alt={j.materi}
                                loading="lazy"
                                decoding="async"
                                onError={() =>
                                  setBrokenImages((prev) => ({ ...prev, [`j-${j.id}-${idx}`]: true }))
                                }
                                className="w-full h-16 rounded-lg object-cover border border-slate-200"
                              />
                            ) : null
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 5. Sebaran Predikat & Prestasi Ekskul */}
        {(predikat_pct || prestasi.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {predikat_pct && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4',
                  prestasi.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-600" />
                  Sebaran Predikat Penilaian Ekskul
                </h3>
                <div className="space-y-2.5">
                  {[
                    { label: 'Predikat A (Sangat Baik)', val: predikat_pct.A, color: 'bg-emerald-500' },
                    { label: 'Predikat B (Baik)', val: predikat_pct.B, color: 'bg-indigo-500' },
                    { label: 'Predikat C (Cukup)', val: predikat_pct.C, color: 'bg-amber-500' },
                    { label: 'Predikat D (Perlu Pembinaan)', val: predikat_pct.D, color: 'bg-rose-500' },
                  ].map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{row.label}</span>
                        <span className="font-extrabold text-slate-900 dark:text-white">{row.val}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className={cn('h-full rounded-full', row.color)} style={{ width: `${row.val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {prestasi.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4',
                  predikat_pct ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  Prestasi &amp; Kejuaraan {eskul.nama} ({prestasi.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {prestasi.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/50 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                          {p.kategori}
                        </span>
                        {p.tanggal && (
                          <span className="text-[10px] text-slate-400">
                            {new Date(p.tanggal).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">{p.nama_prestasi}</h4>
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {p.nama_siswa} {p.nama_kelas ? `• ${p.nama_kelas}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 6. Warta & Berita Terkait */}
        {articles.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-blue-600" />
              Warta &amp; Kegiatan {eskul.nama}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {articles.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => onSelectArticle?.(art.slug)}
                  className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden hover:border-blue-400 hover:shadow-md transition cursor-pointer flex flex-col"
                >
                  {art.cover_image && !brokenImages[`art-${art.id}`] && (
                    <img
                      src={resolveProfilePhotoUrl(art.cover_image)}
                      alt={art.title}
                      loading="lazy"
                      decoding="async"
                      onError={() => setBrokenImages((prev) => ({ ...prev, [`art-${art.id}`]: true }))}
                      className="w-full h-36 object-cover"
                    />
                  )}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-blue-600">{art.category}</span>
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white line-clamp-2 mt-0.5">
                        {art.title}
                      </h4>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600">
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

UniversalEskulShowcaseView.displayName = 'UniversalEskulShowcaseView';
