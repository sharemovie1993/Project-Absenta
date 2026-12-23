import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Building2,
  GraduationCap,
  Layers,
  Award,
  Newspaper,
  ChevronRight,
  AlertCircle,
  ArrowLeft,
  Wrench,
  UserCheck,
  FileDown,
} from 'lucide-react';
import { publicPortalApi } from '@/api/public-portal.api';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';
import { ClassroomSeatingLayout } from '../shared/ClassroomSeatingLayout';
import { JurusanAlumniSection } from './JurusanAlumniSection';
import { JurusanEcosystemBlocks } from './JurusanEcosystemBlocks';

export interface UniversalJurusanShowcaseViewProps {
  tenantSlug: string;
  jurusanKey: string;
  hideLayout?: boolean;
  isModal?: boolean;
  onBack?: () => void;
  onSelectArticle?: (articleSlug: string) => void;
}

/**
 * Universal Role-Ready View (DRY) untuk Showcase Konsentrasi Keahlian / Jurusan.
 * Dapat dipanggil oleh:
 * 1. Halaman Publik Portal Sekolah (/portal/:tenantSlug/jurusan/:jurusanKey)
 * 2. Tab / Modal di Dashboard Kaprog, Kurikulum, & Kepsek (hideLayout={true} / isModal={true})
 */
export const UniversalJurusanShowcaseView: React.FC<UniversalJurusanShowcaseViewProps> = React.memo(
  ({ tenantSlug, jurusanKey, hideLayout = false, isModal = false, onBack, onSelectArticle }) => {
    const [activeTingkat, setActiveTingkat] = useState<number | 'ALL'>('ALL');
    const [selectedRombelId, setSelectedRombelId] = useState<string | null>(null);
    const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

    const {
      data: detail,
      isLoading: loading,
      error: queryError,
    } = useQuery({
      queryKey: ['public-jurusan-detail', tenantSlug, jurusanKey],
      queryFn: async () => {
        const res = await publicPortalApi.getJurusanDetail(tenantSlug, jurusanKey);
        if (!res.success || !res.data) {
          throw new Error('Data konsentrasi keahlian tidak ditemukan.');
        }
        return res.data;
      },
      enabled: Boolean(tenantSlug && jurusanKey),
      staleTime: 3 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    });

    const error = queryError instanceof Error ? queryError.message : null;

    useEffect(() => {
      if (detail?.rombel_list?.length) {
        setSelectedRombelId((prev) =>
          prev && detail.rombel_list.some((r) => r.id === prev) ? prev : detail.rombel_list[0].id
        );
      } else {
        setSelectedRombelId(null);
      }
      setActiveTingkat('ALL');
    }, [detail?.jurusan?.id]);

    const availableTingkat = useMemo(() => {
      if (!detail) return [];
      return Array.from(new Set(detail.rombel_list.map((r) => r.tingkat))).sort((a, b) => a - b);
    }, [detail]);

    const filteredRombels = useMemo(() => {
      if (!detail) return [];
      if (activeTingkat === 'ALL') return detail.rombel_list;
      return detail.rombel_list.filter((r) => r.tingkat === activeTingkat);
    }, [detail, activeTingkat]);

    const activeRombel = useMemo(() => {
      if (!detail) return null;
      return (
        filteredRombels.find((r) => r.id === selectedRombelId) ||
        filteredRombels[0] ||
        null
      );
    }, [detail, filteredRombels, selectedRombelId]);

    if (loading) {
      return (
        <div className={cn('space-y-6 animate-pulse', isModal && 'p-2 sm:p-4')} aria-busy="true">
          {/* Pre-Allocated Hero Skeleton (CLS ~0.00) */}
          <div className="min-h-[168px] rounded-3xl bg-slate-200 dark:bg-slate-800 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-300 dark:bg-slate-700 shrink-0" />
              <div className="space-y-2.5">
                <div className="h-4 w-32 rounded-full bg-slate-300 dark:bg-slate-700" />
                <div className="h-7 w-60 rounded-xl bg-slate-300 dark:bg-slate-700" />
                <div className="h-4 w-44 rounded-lg bg-slate-300 dark:bg-slate-700" />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full lg:w-auto">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 sm:w-24 rounded-2xl bg-slate-300 dark:bg-slate-700" />
              ))}
            </div>
          </div>
          {/* Pre-Allocated Rombel & Seating Skeleton */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            ))}
          </div>
          <div className="min-h-[320px] rounded-3xl bg-slate-200/80 dark:bg-slate-800/80" />
        </div>
      );
    }

    if (error || !detail) {
      return (
        <div className="max-w-lg mx-auto my-12 p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Jurusan Tidak Ditemukan</h3>
          <p className="text-xs text-slate-500">{error || 'Konsentrasi keahlian belum tersedia.'}</p>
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

    const {
      jurusan,
      summary,
      pengelola,
      guru_produktif,
      mapel_produktif,
      struktur_kurikulum = [],
      fasilitas,
      articles,
      alumni,
      dudi_pkl,
      prestasi,
      ukk,
      tefa,
      eskul_binaan,
    } = detail;
    const rawColor = (jurusan.warna || '').trim();
    const isValidHex6 = /^#[0-9a-fA-F]{6}$/.test(rawColor) && rawColor.toLowerCase() !== '#ffffff';
    const accent = isValidHex6 ? rawColor : '#2563EB';
    const logoSrc = jurusan.logo_url && !brokenImages['hero-logo'] ? resolveProfilePhotoUrl(jurusan.logo_url) : null;
    const badgeCode = jurusan.kode || jurusan.singkatan || 'JURUSAN';
    const kpiItems = [
      { label: 'Rombel Aktif', val: summary.total_rombel },
      { label: 'Siswa Aktif', val: summary.total_siswa },
      { label: 'Guru Produktif', val: summary.total_guru },
      ...(summary.total_alumni > 0
        ? [{ label: 'Alumni', val: summary.total_alumni }]
        : [{ label: 'Ruang & Lab', val: summary.total_fasilitas }]),
    ];

    const lakiPct =
      summary.total_siswa > 0 ? Math.round((summary.siswa_laki / summary.total_siswa) * 100) : 0;
    const perempuanPct = summary.total_siswa > 0 ? Math.max(0, 100 - lakiPct) : 0;

    // Agregasi siswa per tingkat (X, XI, XII)
    const tingkatBreakdown = availableTingkat.map((t) => {
      const rombels = detail.rombel_list.filter((r) => r.tingkat === t);
      const total = rombels.reduce((acc, r) => acc + r.total_siswa, 0);
      const laki = rombels.reduce((acc, r) => acc + r.laki, 0);
      const perempuan = rombels.reduce((acc, r) => acc + r.perempuan, 0);
      return {
        tingkat: t,
        label: t === 10 ? 'Kelas X' : t === 11 ? 'Kelas XI' : t === 12 ? 'Kelas XII' : `Tingkat ${t}`,
        rombelCount: rombels.length,
        total,
        laki,
        perempuan,
      };
    });

    // Pengelompokan Struktur Kurikulum (atau fallback mapel_produktif)
    const groupedKurikulum = (() => {
      const order = [
        'Kelompok Mata Pelajaran Umum',
        'Kelompok Mata Pelajaran Kejuruan',
        'Mata Pelajaran Pilihan & Muatan Lokal',
      ];
      if (struktur_kurikulum.length > 0) {
        const map = new Map<string, typeof struktur_kurikulum>();
        for (const item of struktur_kurikulum) {
          const list = map.get(item.kelompok) || [];
          list.push(item);
          map.set(item.kelompok, list);
        }
        return order
          .filter((k) => map.has(k))
          .map((k) => ({ kelompok: k, items: map.get(k)! }));
      }
      if (mapel_produktif.length > 0) {
        const map = new Map<string, Array<{ nama: string; kode: string | null }>>();
        for (const m of mapel_produktif) {
          const raw = String(m.kelompok || '').toUpperCase();
          const grp =
            raw.includes('KEJURUAN') || raw.includes('PRODUKTIF') || raw === 'B' || /^(DDPK|KK|MPP|MP-)/i.test(m.nama)
              ? 'Kelompok Mata Pelajaran Kejuruan'
              : raw.includes('MULOK') || raw.includes('PILIHAN') || raw === 'C' || /sunda|daerah/i.test(m.nama)
                ? 'Mata Pelajaran Pilihan & Muatan Lokal'
                : 'Kelompok Mata Pelajaran Umum';
          const list = map.get(grp) || [];
          list.push({ nama: m.nama, kode: m.kode });
          map.set(grp, list);
        }
        return order
          .filter((k) => map.has(k))
          .map((k) => ({
            kelompok: k,
            items: map.get(k)!.map((m, idx) => ({
              nama: m.nama,
              kode: m.kode,
              kelompok: k,
              jp_x: 0,
              jp_xi: 0,
              jp_xii: 0,
              urutan: idx,
            })),
          }));
      }
      return [];
    })();

    const hasJpData = struktur_kurikulum.length > 0;
    const totalJpX = struktur_kurikulum.reduce((acc, i) => acc + i.jp_x, 0);
    const totalJpXi = struktur_kurikulum.reduce((acc, i) => acc + i.jp_xi, 0);
    const totalJpXii = struktur_kurikulum.reduce((acc, i) => acc + i.jp_xii, 0);

    return (
      <div className={cn('space-y-6 sm:space-y-8 overflow-x-hidden', isModal && 'p-2 sm:p-4', hideLayout && 'space-y-6')}>
        {/* 1. Hero Profil Jurusan (Always High-Contrast Dark Slate + Safe Accent Glow) */}
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
          {/* Top Accent Bar */}
          <div style={{ backgroundColor: accent }} className="absolute top-0 left-0 right-0 h-1.5" />
          {/* Subtle Accent Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full blur-3xl opacity-25"
            style={{ backgroundColor: accent }}
          />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 sm:gap-5">
              {logoSrc ? (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-2.5 flex items-center justify-center shrink-0 shadow-md">
                  <img
                    src={logoSrc}
                    alt={jurusan.nama}
                    decoding="async"
                    onError={() => setBrokenImages((prev) => ({ ...prev, 'hero-logo': true }))}
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0 text-lg font-black uppercase">
                  {badgeCode}
                </div>
              )}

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
                  <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-extrabold uppercase tracking-wider">
                    {badgeCode}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-black/25 text-[11px] font-semibold">
                    {jurusan.durasi_jurusan === '4_TAHUN' ? 'Program 4 Tahun' : 'Program 3 Tahun'}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                  {jurusan.nama}
                </h1>
                {jurusan.program_keahlian && (
                  <p className="text-xs sm:text-sm text-white/85 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>Bidang Keahlian: {jurusan.program_keahlian}</span>
                  </p>
                )}
                {jurusan.brochure_url && (
                  <div className="pt-1.5">
                    <a
                      href={resolveProfilePhotoUrl(jurusan.brochure_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-extrabold shadow-sm transition"
                    >
                      <FileDown className="w-3.5 h-3.5 text-blue-600" />
                      <span>Unduh Brosur Jurusan (PDF)</span>
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* 4 Ringkasan KPI */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              {kpiItems.map((s) => (
                <div
                  key={s.label}
                  className="px-3.5 py-2.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 text-center"
                >
                  <div className="text-xl sm:text-2xl font-black leading-none text-white">
                    {s.val.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-300 mt-1">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 1b. Analitik Demografi Siswa (Total, Laki-laki vs Perempuan, & Sebaran per Tingkat) */}
        {summary.total_siswa > 0 && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Komposisi Gender L / P */}
            <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Analitik Peserta Didik
                  </span>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Komposisi Siswa Laki-laki &amp; Perempuan
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  {summary.total_siswa.toLocaleString('id-ID')} Siswa
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    className="h-full bg-sky-500 transition-all duration-500"
                    style={{ width: `${lakiPct}%` }}
                    title={`Laki-laki: ${summary.siswa_laki} (${lakiPct}%)`}
                  />
                  <div
                    className="h-full bg-rose-500 transition-all duration-500"
                    style={{ width: `${perempuanPct}%` }}
                    title={`Perempuan: ${summary.siswa_perempuan} (${perempuanPct}%)`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
                      <div>
                        <div className="text-[10px] font-bold text-sky-700 dark:text-sky-300 uppercase">Laki-laki</div>
                        <div className="text-base font-black text-slate-900 dark:text-white leading-tight">
                          {summary.siswa_laki.toLocaleString('id-ID')}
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
                          {summary.siswa_perempuan.toLocaleString('id-ID')}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-rose-700 dark:text-rose-300">{perempuanPct}%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Sebaran per Tingkat X / XI / XII */}
            <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 shadow-2xs">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Distribusi Angkatan Aktif
                </span>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Sebaran Siswa &amp; Rombel per Tingkat
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {tingkatBreakdown.map((tb) => {
                  const pct = summary.total_siswa > 0 ? Math.round((tb.total / summary.total_siswa) * 100) : 0;
                  return (
                    <div
                      key={tb.tingkat}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">{tb.label}</span>
                        <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          {tb.rombelCount} Rombel
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-black text-slate-900 dark:text-white">
                          {tb.total.toLocaleString('id-ID')}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: accent }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                        <span className="text-sky-600 dark:text-sky-400">L: {tb.laki}</span>
                        <span className="text-rose-600 dark:text-rose-400">P: {tb.perempuan}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* 2. Formasi Kelas & Visualisasi Layout Meja Duduk Siswa (Highlight Utama) */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-600">
                <Layers className="w-3.5 h-3.5" />
                Formasi Rombongan Belajar
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                Daftar Kelas &amp; Denah Meja Duduk Siswa
              </h2>
            </div>

            {/* Filter Tingkat X / XI / XII */}
            {availableTingkat.length > 1 && (
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-fit">
                <button
                  type="button"
                  onClick={() => setActiveTingkat('ALL')}
                  className={cn(
                    'px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer',
                    activeTingkat === 'ALL'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  )}
                >
                  Semua ({detail.rombel_list.length})
                </button>
                {availableTingkat.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setActiveTingkat(t)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer',
                      activeTingkat === t
                        ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    )}
                  >
                    Kelas {t === 10 ? 'X' : t === 11 ? 'XI' : t === 12 ? 'XII' : t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredRombels.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
              Belum ada rombel aktif untuk jurusan ini.
            </div>
          ) : (
            <>
              {/* Kartu Pilihan Rombel */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {filteredRombels.map((rombel) => {
                  const isSelected = activeRombel?.id === rombel.id;
                  return (
                    <button
                      key={rombel.id}
                      type="button"
                      onClick={() => setSelectedRombelId(rombel.id)}
                      className={cn(
                        'text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2',
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-500/30'
                          : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-blue-400 hover:shadow-xs'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold truncate">{rombel.nama_kelas}</span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                            isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          )}
                        >
                          {rombel.total_siswa} siswa
                        </span>
                      </div>
                      <div
                        className={cn(
                          'text-[11px] truncate',
                          isSelected ? 'text-blue-100' : 'text-slate-500'
                        )}
                      >
                        Wali: {rombel.wali_kelas?.nama || '-'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Layout Meja Duduk Siswa untuk Kelas Terpilih */}
              {activeRombel && (
                <ClassroomSeatingLayout
                  kelasNama={activeRombel.nama_kelas}
                  tingkat={activeRombel.tingkat}
                  waliKelas={activeRombel.wali_kelas}
                  students={activeRombel.students}
                  accentColor={accent}
                />
              )}
            </>
          )}
        </section>

        {/* 2b. Alumni & Jejak Lulusan (Tracer Study BMW) */}
        <JurusanAlumniSection alumni={alumni} jurusanNama={jurusan.nama} />

        {/* 2c. Ekosistem Jurusan: Mitra DUDI & PKL, Sertifikasi UKK, Prestasi, TEFA, & Eskul Binaan */}
        <JurusanEcosystemBlocks
          tenantSlug={tenantSlug}
          jurusanNama={jurusan.nama}
          dudiPkl={dudi_pkl}
          prestasi={prestasi}
          ukk={ukk}
          tefa={tefa}
          eskulBinaan={eskul_binaan}
        />

        {/* 3. Pengelola Jurusan & Tim Guru Produktif */}
        {(pengelola.length > 0 || guru_produktif.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {pengelola.length > 0 && (
              <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  Struktur Pengelola Jurusan
                </h3>
                <div className="space-y-2.5">
                  {pengelola.map((p, idx) => (
                    <div
                      key={`${p.nama}-${idx}`}
                      className="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70"
                    >
                      {p.foto && !brokenImages[`p-${idx}`] ? (
                        <img
                          src={resolveProfilePhotoUrl(p.foto)}
                          alt={p.nama}
                          loading="lazy"
                          decoding="async"
                          onError={() => setBrokenImages((prev) => ({ ...prev, [`p-${idx}`]: true }))}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                          {p.nama.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{p.nama}</div>
                        <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 truncate">{p.jabatan}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {guru_produktif.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3.5',
                  pengelola.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-indigo-600" />
                  Tim Pendidik &amp; Guru Produktif ({guru_produktif.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {guru_produktif.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60"
                    >
                      {g.foto && !brokenImages[`g-${g.id}`] ? (
                        <img
                          src={resolveProfilePhotoUrl(g.foto)}
                          alt={g.nama}
                          loading="lazy"
                          decoding="async"
                          onError={() => setBrokenImages((prev) => ({ ...prev, [`g-${g.id}`]: true }))}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                          {g.nama.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{g.nama}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {g.mapel.slice(0, 2).join(' • ') || 'Guru Produktif'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. Struktur Kurikulum & Fasilitas Lab/Bengkel */}
        {(groupedKurikulum.length > 0 || fasilitas.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {groupedKurikulum.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4',
                  fasilitas.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Award className="w-4 h-4 text-emerald-600" />
                      Struktur Kurikulum &amp; Mata Pelajaran
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {hasJpData
                        ? 'Alokasi Jam Pelajaran (JP) per minggu berdasarkan Kurikulum Merdeka'
                        : 'Dikelompokkan berdasarkan Mata Pelajaran Umum, Kejuruan, dan Muatan Lokal'}
                    </p>
                  </div>
                  {hasJpData && (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      {struktur_kurikulum.length} Mapel
                    </span>
                  )}
                </div>

                {hasJpData ? (
                  <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <th className="py-2.5 px-3 w-8 text-center">No</th>
                          <th className="py-2.5 px-3">Mata Pelajaran</th>
                          <th className="py-2.5 px-2.5 text-center w-12">X</th>
                          <th className="py-2.5 px-2.5 text-center w-12">XI</th>
                          <th className="py-2.5 px-2.5 text-center w-12">XII</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {groupedKurikulum.map((grp) => (
                          <React.Fragment key={grp.kelompok}>
                            <tr className="bg-slate-100/70 dark:bg-slate-800/40">
                              <td
                                colSpan={5}
                                className="py-2 px-3 text-[11px] font-extrabold text-slate-700 dark:text-slate-200"
                              >
                                {grp.kelompok}
                              </td>
                            </tr>
                            {grp.items.map((m, idx) => (
                              <tr
                                key={`${grp.kelompok}-${m.nama}`}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                              >
                                <td className="py-2 px-3 text-center text-[11px] text-slate-400 font-semibold">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-100">
                                  {m.nama}
                                </td>
                                <td className="py-2 px-2.5 text-center font-bold text-slate-700 dark:text-slate-300">
                                  {m.jp_x > 0 ? m.jp_x : <span className="text-slate-300 dark:text-slate-600">—</span>}
                                </td>
                                <td className="py-2 px-2.5 text-center font-bold text-slate-700 dark:text-slate-300">
                                  {m.jp_xi > 0 ? m.jp_xi : <span className="text-slate-300 dark:text-slate-600">—</span>}
                                </td>
                                <td className="py-2 px-2.5 text-center font-bold text-slate-700 dark:text-slate-300">
                                  {m.jp_xii > 0 ? m.jp_xii : <span className="text-slate-300 dark:text-slate-600">—</span>}
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-900 text-white text-[11px] font-extrabold">
                          <td colSpan={2} className="py-2.5 px-3">
                            Total Jam Pelajaran / Minggu
                          </td>
                          <td className="py-2.5 px-2.5 text-center">{totalJpX}</td>
                          <td className="py-2.5 px-2.5 text-center">{totalJpXi}</td>
                          <td className="py-2.5 px-2.5 text-center">{totalJpXii}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupedKurikulum.map((grp) => (
                      <div key={grp.kelompok} className="space-y-2">
                        <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                          {grp.kelompok}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {grp.items.map((m) => (
                            <span
                              key={m.nama}
                              className={cn(
                                'px-2.5 py-1 rounded-xl border text-[11px] font-semibold',
                                grp.kelompok.includes('Kejuruan')
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              )}
                            >
                              {m.nama}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {fasilitas.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3',
                  groupedKurikulum.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-600" />
                  Ruang Praktik, Lab &amp; Fasilitas ({fasilitas.length})
                </h3>
                <div className="grid grid-cols-1 gap-2.5 max-h-[480px] overflow-y-auto pr-1">
                  {fasilitas.map((f) => {
                    const isPracticeRoom = /lab|bengkel|workshop|praktik|studio|dapur|kitchen|hotel|kantor/i.test(f.nama);
                    return (
                      <div
                        key={f.id}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                            <Building2 className={cn('w-3.5 h-3.5 shrink-0', isPracticeRoom ? 'text-amber-600' : 'text-blue-500')} />
                            {f.nama}
                          </span>
                          {f.total_aset > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                              {f.total_aset} aset
                            </span>
                          ) : (
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                                isPracticeRoom
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                              )}
                            >
                              {isPracticeRoom ? 'Ruang Praktik' : 'Ruang Belajar'}
                            </span>
                          )}
                        </div>
                        {f.deskripsi && <p className="text-[11px] text-slate-500 line-clamp-2">{f.deskripsi}</p>}
                        {f.sample_assets.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {f.sample_assets.map((a, idx) => (
                              <span
                                key={`${a}-${idx}`}
                                className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] text-slate-600 dark:text-slate-300"
                              >
                                {a}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 5. Warta & Berita Terkait Jurusan */}
        {articles.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-blue-600" />
              Warta &amp; Kegiatan {jurusan.nama}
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

UniversalJurusanShowcaseView.displayName = 'UniversalJurusanShowcaseView';
