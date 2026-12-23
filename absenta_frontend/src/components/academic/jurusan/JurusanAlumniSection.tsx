import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  GraduationCap,
  Store,
  Users,
  Search,
  Sparkles,
  Building2,
  Calendar,
  ChevronDown,
} from 'lucide-react';
import type { PublicJurusanAlumniSection, PublicJurusanAlumniItem } from '@/api/public-portal.api';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';

export interface JurusanAlumniSectionProps {
  alumni?: PublicJurusanAlumniSection | null;
  jurusanNama: string;
}

type StatusFilter = 'ALL' | 'BEKERJA' | 'KULIAH' | 'WIRAUSAHA' | 'ALUMNI';

const PAGE_SIZE = 12;

function getInitials(name: string): string {
  return (name || 'AL')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

const STATUS_BADGE_MAP: Record<
  PublicJurusanAlumniItem['status_bmw'],
  { bg: string; text: string; icon: React.ComponentType<{ className?: string }> }
> = {
  BEKERJA: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800',
    text: 'text-emerald-700 dark:text-emerald-300',
    icon: Briefcase,
  },
  KULIAH: {
    bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800',
    text: 'text-blue-700 dark:text-blue-300',
    icon: GraduationCap,
  },
  WIRAUSAHA: {
    bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800',
    text: 'text-amber-700 dark:text-amber-300',
    icon: Store,
  },
  MENCARI_KERJA: {
    bg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    text: 'text-slate-600 dark:text-slate-300',
    icon: Users,
  },
  ALUMNI: {
    bg: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800',
    text: 'text-indigo-700 dark:text-indigo-300',
    icon: GraduationCap,
  },
};

/**
 * Komponen Reusable Alumni & Tracer Study BMW per Jurusan.
 * Privacy-safe: hanya menampilkan nama, foto, angkatan, status BMW, dan instansi/kampus.
 */
export const JurusanAlumniSection: React.FC<JurusanAlumniSectionProps> = React.memo(
  ({ alumni, jurusanNama }) => {
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
    const [yearFilter, setYearFilter] = useState<number | 'ALL'>('ALL');
    const [search, setSearch] = useState('');
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

    const items = alumni?.items ?? [];

    const filteredItems = useMemo(() => {
      const q = search.trim().toLowerCase();
      return items.filter((item) => {
        if (statusFilter !== 'ALL') {
          if (statusFilter === 'ALUMNI') {
            if (item.status_bmw !== 'ALUMNI' && item.status_bmw !== 'MENCARI_KERJA') return false;
          } else if (item.status_bmw !== statusFilter) {
            return false;
          }
        }
        if (yearFilter !== 'ALL' && item.tahun_lulus !== yearFilter) return false;
        if (q) {
          const hay = `${item.nama} ${item.instansi || ''} ${item.posisi_atau_prodi || ''} ${item.kelas_terakhir || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }, [items, statusFilter, yearFilter, search]);

    const visibleItems = useMemo(
      () => filteredItems.slice(0, visibleCount),
      [filteredItems, visibleCount]
    );

    if (!alumni || (alumni.total_alumni === 0 && items.length === 0)) {
      return (
        <section
          id="jurusan-alumni"
          className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-6 text-center space-y-2"
        >
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 mx-auto flex items-center justify-center">
            <GraduationCap className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Alumni &amp; Jejak Lulusan {jurusanNama}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Data lulusan dan Tracer Study BMW untuk jurusan ini belum tercatat di sistem.
          </p>
        </section>
      );
    }

    const hasTracerStats = alumni.total_tracer > 0;

    return (
      <section
        id="jurusan-alumni"
        className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              <Sparkles className="w-3.5 h-3.5" />
              Tracer Study &amp; Jejak Lulusan
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              Alumni {jurusanNama} ({alumni.total_alumni.toLocaleString('id-ID')})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasTracerStats
                ? `Berdasarkan ${alumni.total_tracer.toLocaleString('id-ID')} responden Tracer Study BMW (Bekerja, Melanjutkan, Wirausaha).`
                : 'Daftar lulusan resmi yang tercatat pada konsentrasi keahlian ini.'}
            </p>
          </div>

          {hasTracerStats && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800 shrink-0 w-fit">
              <span className="text-lg font-black text-emerald-700 dark:text-emerald-300 leading-none">
                {alumni.serapan_total_pct}%
              </span>
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 leading-tight">
                Total Serapan<br />BMW Lulusan
              </span>
            </div>
          )}
        </div>

        {/* Statistik BMW (Hanya tampil jika data tracer riil tersedia) */}
        {hasTracerStats && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                label: 'Bekerja di Industri',
                count: alumni.bekerja_count,
                pct: alumni.bekerja_pct,
                barClass: 'bg-emerald-500',
                badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
                icon: Briefcase,
              },
              {
                label: 'Melanjutkan Kuliah',
                count: alumni.kuliah_count,
                pct: alumni.kuliah_pct,
                barClass: 'bg-blue-500',
                badgeClass: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
                icon: GraduationCap,
              },
              {
                label: 'Wirausaha Mandiri',
                count: alumni.wirausaha_count,
                pct: alumni.wirausaha_pct,
                barClass: 'bg-amber-500',
                badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
                icon: Store,
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold', stat.badgeClass)}>
                      <Icon className="w-3.5 h-3.5" />
                      {stat.label}
                    </span>
                    <span className="text-sm font-black text-slate-900 dark:text-white">{stat.pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full transition-all duration-500', stat.barClass)}
                      style={{ width: `${Math.min(100, Math.max(0, stat.pct))}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium">
                    <strong className="text-slate-700 dark:text-slate-200">{stat.count}</strong> alumni tercatat
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Toolbar Filter: Status BMW + Angkatan + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { key: 'ALL', label: `Semua (${items.length})` },
                ...(alumni.bekerja_count > 0 ? [{ key: 'BEKERJA' as const, label: `Bekerja (${alumni.bekerja_count})` }] : []),
                ...(alumni.kuliah_count > 0 ? [{ key: 'KULIAH' as const, label: `Kuliah (${alumni.kuliah_count})` }] : []),
                ...(alumni.wirausaha_count > 0 ? [{ key: 'WIRAUSAHA' as const, label: `Wirausaha (${alumni.wirausaha_count})` }] : []),
              ] as Array<{ key: StatusFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={statusFilter === tab.key}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={cn(
                  'min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border',
                  statusFilter === tab.key
                    ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600 shadow-2xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                )}
              >
                {tab.label}
              </button>
            ))}

            {alumni.tahun_lulus_options.length > 0 && (
              <select
                aria-label="Filter Angkatan Tahun Lulus"
                value={yearFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setYearFilter(val === 'ALL' ? 'ALL' : Number(val));
                  setVisibleCount(PAGE_SIZE);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">Semua Angkatan</option>
                {alumni.tahun_lulus_options.map((yr) => (
                  <option key={yr} value={yr}>
                    Angkatan {yr}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Cari nama alumni, perusahaan, atau kampus"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Cari alumni, perusahaan, kampus..."
              className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Grid Kartu Alumni */}
        {visibleItems.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
            Tidak ada data alumni yang cocok dengan filter pencarian.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleItems.map((al) => {
                const badge = STATUS_BADGE_MAP[al.status_bmw] || STATUS_BADGE_MAP.ALUMNI;
                const BadgeIcon = badge.icon;
                const photoUrl = al.foto && !brokenPhotos[al.id] ? resolveProfilePhotoUrl(al.foto) : '';

                return (
                  <div
                    key={al.id}
                    className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex items-start gap-3 hover:border-blue-300 transition"
                  >
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={al.nama}
                        loading="lazy"
                        decoding="async"
                        onError={() => setBrokenPhotos((prev) => ({ ...prev, [al.id]: true }))}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-extrabold text-xs flex items-center justify-center shrink-0">
                        {getInitials(al.nama)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {al.nama}
                        </h4>
                        {al.tahun_lulus && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-500 shrink-0">
                            <Calendar className="w-3 h-3" />
                            {al.tahun_lulus}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border',
                            badge.bg,
                            badge.text
                          )}
                        >
                          <BadgeIcon className="w-2.5 h-2.5" />
                          {al.status_label}
                        </span>
                        {al.kelas_terakhir && (
                          <span className="text-[10px] text-slate-400 truncate">{al.kelas_terakhir}</span>
                        )}
                      </div>

                      {(al.instansi || al.posisi_atau_prodi) && (
                        <div className="pt-0.5 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1">
                          <Building2 className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2 leading-snug">
                            {al.instansi ? <strong className="text-slate-800 dark:text-slate-100">{al.instansi}</strong> : null}
                            {al.instansi && al.posisi_atau_prodi ? ' — ' : ''}
                            {al.posisi_atau_prodi || ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredItems.length > visibleCount && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                >
                  <span>
                    Tampilkan Lebih Banyak ({filteredItems.length - visibleCount} tersisa)
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    );
  }
);

JurusanAlumniSection.displayName = 'JurusanAlumniSection';
