import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Search,
  RefreshCw,
  Calendar,
  MapPin,
  Clock,
  FileText,
  Home,
  Users,
  BookOpen,
} from 'lucide-react';
import {
  getStudentPoinCatatan,
  type ParentPoinCatatanItem,
} from '@/api/parent.api';
import { cn } from '@/lib/utils';

interface ParentPoinCatatanTabProps {
  siswaId: string;
  studentName?: string;
}

type FilterKey = 'semua' | 'prestasi' | 'pelanggaran' | 'bk';

function formatTanggalId(iso: string): string {
  if (!iso) return '-';
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function getStatusBadge(item: ParentPoinCatatanItem): { label: string; className: string } {
  const s = String(item.status || '').toUpperCase();
  if (item.type === 'PRESTASI') {
    return {
      label: 'Tercatat',
      className:
        'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
    };
  }
  if (s === 'SELESAI' || s === 'HADIR') {
    return {
      label: s === 'HADIR' ? 'Hadir Pertemuan' : 'Selesai',
      className:
        'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
    };
  }
  if (s === 'PROSES' || s === 'DIKIRIM' || s === 'TERJADWAL') {
    const labelMap: Record<string, string> = {
      PROSES: 'Dalam Pembinaan',
      DIKIRIM: 'Undangan Terkirim',
      TERJADWAL: 'Terjadwal',
    };
    return {
      label: labelMap[s] || s,
      className:
        'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25',
    };
  }
  if (s === 'TIDAK_HADIR') {
    return {
      label: 'Tidak Hadir',
      className: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25',
    };
  }
  if (s === 'RUJUKAN') {
    return {
      label: 'Rujukan',
      className: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25',
    };
  }
  return {
    label: s === 'BARU' ? 'Baru' : item.status || 'Tercatat',
    className:
      'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/50 dark:border-slate-700/60',
  };
}

function getBkSubtypeLabel(subtype: ParentPoinCatatanItem['subtype']): string {
  switch (subtype) {
    case 'PEMANGGILAN_ORTU':
      return 'Pemanggilan Orang Tua';
    case 'HOME_VISIT':
      return 'Kunjungan Rumah';
    case 'KASUS_BK':
    default:
      return 'Catatan BK';
  }
}

export const ParentPoinCatatanTab: React.FC<ParentPoinCatatanTabProps> = ({
  siswaId,
  studentName,
}) => {
  const [filter, setFilter] = useState<FilterKey>('semua');
  const [searchQuery, setSearchQuery] = useState('');

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['parent-poin-catatan', siswaId],
    queryFn: () => getStudentPoinCatatan(siswaId),
    enabled: Boolean(siswaId),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: (prev) => prev,
  });

  const summary = data?.summary ?? {
    total_poin_prestasi: 0,
    total_poin_pelanggaran: 0,
    saldo_poin: 0,
    jumlah_prestasi: 0,
    jumlah_pelanggaran: 0,
    jumlah_catatan_bk: 0,
    pelanggaran_aktif: 0,
  };

  const items = data?.items ?? [];

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'prestasi' && item.type !== 'PRESTASI') return false;
      if (filter === 'pelanggaran' && item.type !== 'PELANGGARAN') return false;
      if (filter === 'bk' && item.type !== 'CATATAN_BK') return false;

      if (!q) return true;
      const haystack = `${item.judul} ${item.kategori} ${item.keterangan || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, filter, searchQuery]);

  if (isLoading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 animate-pulse"
            >
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800 mb-3" />
              <div className="h-6 w-20 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 rounded-2xl bg-slate-100/80 dark:bg-slate-800/50 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 shadow-sm text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <AlertTriangle size={22} />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            Gagal Memuat Catatan Prestasi &amp; Kedisiplinan
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Terjadi gangguan saat mengambil data dari server sekolah. Silakan coba lagi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold cursor-pointer hover:opacity-90 transition-opacity"
        >
          <RefreshCw size={13} className={cn(isFetching && 'animate-spin')} />
          <span>Coba Lagi</span>
        </button>
      </div>
    );
  }

  const filterOptions: Array<{
    key: FilterKey;
    label: string;
    activeClass: string;
  }> = [
    {
      key: 'semua',
      label: `Semua (${items.length})`,
      activeClass:
        'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700',
    },
    {
      key: 'prestasi',
      label: `Prestasi (${summary.jumlah_prestasi})`,
      activeClass:
        'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs border border-slate-200/80 dark:border-slate-700',
    },
    {
      key: 'pelanggaran',
      label: `Pelanggaran (${summary.jumlah_pelanggaran})`,
      activeClass:
        'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs border border-slate-200/80 dark:border-slate-700',
    },
    {
      key: 'bk',
      label: `Catatan BK (${summary.jumlah_catatan_bk})`,
      activeClass:
        'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs border border-slate-200/80 dark:border-slate-700',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top 3 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-3.5">
          <div
            className={cn(
              'w-11 h-11 rounded-2xl flex items-center justify-center shrink-0',
              summary.saldo_poin >= 0
                ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
            )}
          >
            {summary.saldo_poin >= 0 ? <TrendingUp size={22} /> : <TrendingDown size={22} />}
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Saldo Poin Karakter
            </span>
            <p
              className={cn(
                'text-xl sm:text-2xl font-black font-mono leading-tight',
                summary.saldo_poin >= 0
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {summary.saldo_poin > 0 ? `+${summary.saldo_poin}` : summary.saldo_poin} Poin
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {summary.pelanggaran_aktif > 0
                ? `${summary.pelanggaran_aktif} pelanggaran dalam pembinaan`
                : 'Catatan kedisiplinan baik'}
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Award size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Poin Prestasi
            </span>
            <p className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 leading-tight">
              +{summary.total_poin_prestasi} Poin
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {summary.jumlah_prestasi} catatan prestasi
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Poin Pelanggaran
            </span>
            <p className="text-xl sm:text-2xl font-black font-mono text-rose-600 dark:text-rose-400 leading-tight">
              -{summary.total_poin_pelanggaran} Poin
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {summary.jumlah_pelanggaran} catatan pelanggaran
            </p>
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                Catatan Prestasi &amp; Kedisiplinan {studentName || 'Anak'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Terhubung langsung dengan data Kesiswaan &amp; Bimbingan Konseling (BK) sekolah
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto no-scrollbar self-start lg:self-auto max-w-full">
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer select-none whitespace-nowrap',
                  filter === opt.key
                    ? opt.activeClass
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Inline Search (shown when 5+ records exist) */}
        {items.length >= 5 && (
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul prestasi, pelanggaran, kategori, atau keterangan..."
              className="w-full pl-9 pr-4 py-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-medium text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>
        )}

        {/* Record List */}
        {filteredItems.length === 0 ? (
          <div className="py-12 flex flex-col items-center gap-3 text-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <BookOpen size={26} className="text-slate-300 dark:text-slate-600" />
            </div>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {searchQuery.trim()
                ? 'Tidak ditemukan catatan yang sesuai dengan pencarian.'
                : filter === 'prestasi'
                ? 'Belum ada catatan prestasi untuk ananda.'
                : filter === 'pelanggaran'
                ? 'Belum ada catatan pelanggaran untuk ananda.'
                : filter === 'bk'
                ? 'Belum ada catatan BK untuk orang tua.'
                : 'Belum ada catatan prestasi, pelanggaran, maupun BK untuk ananda.'}
            </p>
            <p className="text-[11px] text-slate-400 max-w-xs">
              Data akan tampil otomatis setelah dicatat oleh guru, tim kesiswaan, atau wali kelas.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const isPrestasi = item.type === 'PRESTASI';
              const isPelanggaran = item.type === 'PELANGGARAN';
              const statusBadge = getStatusBadge(item);

              const BkIcon =
                item.subtype === 'HOME_VISIT'
                  ? Home
                  : item.subtype === 'PEMANGGILAN_ORTU'
                  ? Users
                  : FileText;

              return (
                <div
                  key={item.id}
                  className={cn(
                    'p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 transition-all hover:shadow-sm',
                    isPrestasi
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/15 border-emerald-200/70 dark:border-emerald-900/40'
                      : isPelanggaran
                      ? 'bg-rose-50/60 dark:bg-rose-950/15 border-rose-200/70 dark:border-rose-900/40'
                      : 'bg-amber-50/60 dark:bg-amber-950/15 border-amber-200/70 dark:border-amber-900/40'
                  )}
                >
                  {/* Left Content */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                        isPrestasi
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : isPelanggaran
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      )}
                    >
                      {isPrestasi ? (
                        <Award size={19} />
                      ) : isPelanggaran ? (
                        <AlertTriangle size={19} />
                      ) : (
                        <BkIcon size={19} />
                      )}
                    </div>

                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border',
                            isPrestasi
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                              : isPelanggaran
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          )}
                        >
                          {isPrestasi
                            ? 'Prestasi'
                            : isPelanggaran
                            ? 'Pelanggaran'
                            : getBkSubtypeLabel(item.subtype)}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {item.kategori}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          • {formatTanggalId(item.tanggal)}
                        </span>
                        {item.meta?.kelas && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700/60">
                            {item.meta.kelas}
                          </span>
                        )}
                      </div>

                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {item.judul}
                      </h4>

                      {item.keterangan && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {item.keterangan}
                        </p>
                      )}

                      {/* Extra details for parent-visible BK items */}
                      {item.type === 'CATATAN_BK' && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {item.meta?.tanggal_pertemuan && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={12} className="text-amber-600 dark:text-amber-400" />
                              Pertemuan: {formatTanggalId(item.meta.tanggal_pertemuan)}
                            </span>
                          )}
                          {item.meta?.waktu_pertemuan && (
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} className="text-amber-600 dark:text-amber-400" />
                              {item.meta.waktu_pertemuan}
                            </span>
                          )}
                          {item.meta?.tempat_pertemuan && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={12} className="text-amber-600 dark:text-amber-400" />
                              {item.meta.tempat_pertemuan}
                            </span>
                          )}
                          {item.meta?.keterangan_pertemuan && (
                            <p className="w-full text-[11px] text-slate-600 dark:text-slate-300">
                              Catatan Pertemuan: {item.meta.keterangan_pertemuan}
                            </p>
                          )}
                          {item.meta?.hasil && (
                            <p className="w-full text-[11px] text-slate-600 dark:text-slate-300">
                              Hasil Kunjungan: {item.meta.hasil}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Poin & Status */}
                  <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60 dark:border-slate-800/80 gap-2 sm:gap-1.5">
                    {item.type === 'CATATAN_BK' ? (
                      <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                        Info BK
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'text-sm sm:text-base font-black font-mono leading-tight',
                          isPrestasi
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {isPrestasi ? `+${item.poin_abs} Poin` : `-${item.poin_abs} Poin`}
                      </span>
                    )}

                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap',
                        statusBadge.className
                      )}
                    >
                      {statusBadge.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
