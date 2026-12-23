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
} from 'lucide-react';
import { publicPortalApi } from '@/api/public-portal.api';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';
import { ClassroomSeatingLayout } from '../shared/ClassroomSeatingLayout';
import { JurusanAlumniSection } from './JurusanAlumniSection';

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

    const { jurusan, summary, pengelola, guru_produktif, mapel_produktif, fasilitas, articles, alumni } = detail;
    const accent = jurusan.warna && jurusan.warna.toLowerCase() !== '#ffffff' ? jurusan.warna : '#2563EB';
    const logoSrc = jurusan.logo_url && !brokenImages['hero-logo'] ? resolveProfilePhotoUrl(jurusan.logo_url) : null;
    const badgeCode = jurusan.kode || jurusan.singkatan || 'JURUSAN';
    const kpiItems = [
      { label: 'Rombel Aktif', val: summary.total_rombel },
      { label: 'Siswa Aktif', val: summary.total_siswa },
      { label: 'Guru Produktif', val: summary.total_guru },
      ...(summary.total_alumni > 0
        ? [{ label: 'Alumni', val: summary.total_alumni }]
        : [{ label: 'Lab & Bengkel', val: summary.total_fasilitas }]),
    ];

    return (
      <div className={cn('space-y-8 overflow-x-hidden', isModal && 'p-2 sm:p-4', hideLayout && 'space-y-6')}>
        {/* 1. Hero Profil Jurusan */}
        <div
          className="relative rounded-3xl overflow-hidden text-white p-6 sm:p-8 shadow-lg"
          style={{
            background: `linear-gradient(135deg, #0f172a 0%, ${accent}dd 100%)`,
          }}
        >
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
              </div>
            </div>

            {/* 4 Ringkasan KPI */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              {kpiItems.map((s) => (
                <div
                  key={s.label}
                  className="px-3.5 py-2.5 rounded-2xl bg-white/12 backdrop-blur-xs border border-white/20 text-center"
                >
                  <div className="text-xl sm:text-2xl font-black leading-none">{s.val.toLocaleString('id-ID')}</div>
                  <div className="text-[10px] font-semibold text-white/80 mt-1">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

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

        {/* 4. Kurikulum Produktif & Fasilitas Lab/Bengkel */}
        {(mapel_produktif.length > 0 || fasilitas.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {mapel_produktif.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3',
                  fasilitas.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-600" />
                  Mata Pelajaran &amp; Kompetensi Kejuruan
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {mapel_produktif.map((m) => (
                    <span
                      key={m.nama}
                      className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold"
                    >
                      {m.nama}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {fasilitas.length > 0 && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-3',
                  mapel_produktif.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-600" />
                  Fasilitas Laboratorium &amp; Bengkel Praktik ({fasilitas.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {fasilitas.map((f) => (
                    <div
                      key={f.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                          <Building2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          {f.nama}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                          {f.total_aset} unit
                        </span>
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
                  ))}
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
