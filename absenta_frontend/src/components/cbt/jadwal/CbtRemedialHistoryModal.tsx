import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  History,
  X,
  Search,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  AlertCircle,
  Clock,
  FileSpreadsheet,
  Loader2,
  ArrowRight,
  Users,
  Award,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { cbtApi } from '@/api/cbt.api';

export interface CbtRemedialHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  remedialJadwalId: string | null;
}

const policyLabel = (p: string) => {
  if (p === 'max_kktp') return 'Maksimal KKTP';
  if (p === 'highest') return 'Nilai Tertinggi';
  return 'Nilai Murni Terakhir';
};

export const CbtRemedialHistoryModal: React.FC<CbtRemedialHistoryModalProps> = ({
  isOpen,
  onClose,
  remedialJadwalId,
}) => {
  const [search, setSearch] = useState('');
  const [kelasFilter, setKelasFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TUNTAS' | 'BELUM_TUNTAS' | 'BELUM_KERJA' | 'SUSULAN'>('ALL');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cbt-remedial-history', remedialJadwalId],
    queryFn: () => cbtApi.getRemedialHistory(remedialJadwalId!),
    enabled: isOpen && Boolean(remedialJadwalId),
    staleTime: 15 * 1000,
  });

  const kelasOptions = useMemo(() => {
    if (!data?.rows) return [];
    const set = new Set(data.rows.map((r) => r.nama_kelas).filter((k) => k && k !== '-'));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [data?.rows]);

  const filteredRows = useMemo(() => {
    const rows = data?.rows || [];
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (kelasFilter !== 'ALL' && r.nama_kelas !== kelasFilter) return false;
      if (statusFilter === 'TUNTAS' && !r.is_tuntas) return false;
      if (statusFilter === 'BELUM_TUNTAS' && !(r.after_score !== null && !r.is_tuntas)) return false;
      if (statusFilter === 'BELUM_KERJA' && r.after_score !== null) return false;
      if (statusFilter === 'SUSULAN' && !r.is_susulan) return false;
      if (q) {
        return (
          r.nama_siswa.toLowerCase().includes(q) ||
          r.nis.toLowerCase().includes(q) ||
          r.nama_kelas.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.rows, search, kelasFilter, statusFilter]);

  if (!isOpen || !remedialJadwalId) return null;

  const handleExportExcel = async () => {
    if (!data || filteredRows.length === 0) {
      toast.info('Tidak ada data untuk diekspor.');
      return;
    }
    const XLSX = await import('xlsx');
    const exportRows = filteredRows.map((r, i) => ({
      No: i + 1,
      NIS: r.nis,
      'Nama Siswa': r.nama_siswa,
      Kelas: r.nama_kelas,
      Kategori: r.is_susulan ? 'Susulan' : 'Remedial',
      'Nilai Awal (Before)': r.before_score !== null ? r.before_score : 'Belum Ikut',
      'Skor Murni Remedial': r.after_raw_score !== null ? r.after_raw_score : 'Belum Selesai',
      'Benar / Salah':
        r.jumlah_benar !== null && r.jumlah_salah !== null
          ? `${r.jumlah_benar}B / ${r.jumlah_salah}S`
          : '-',
      [`Nilai Final (${policyLabel(data.score_policy)})`]: r.final_score !== null ? r.final_score : '-',
      'Selisih Final (Δ)': r.delta !== null ? (r.delta > 0 ? `+${r.delta}` : String(r.delta)) : '-',
      Status:
        r.after_score === null
          ? 'Belum Mengerjakan'
          : r.is_tuntas
            ? `Tuntas (>= ${data.kktp})`
            : `Belum Tuntas (< ${data.kktp})`,
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Historis Remedial');
    const safeName = (data.mapel_nama || 'CBT').replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `Historis_Before_After_Remedial_${safeName}.xlsx`);
    toast.success('Rekap Historis Before-After berhasil diunduh (Excel).');
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  Rekap Historis Nilai (Before → After Remedial)
                </h3>
                {data && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                    KKTP: {data.kktp} • {policyLabel(data.score_policy)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {data ? `${data.mapel_nama} — ${data.remedial_nama}` : 'Memuat perbandingan nilai ujian utama vs remedial...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={!data || filteredRows.length === 0}
              className="h-8 px-3 text-xs font-bold gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Unduh Excel</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            <span className="text-xs font-medium">Menyusun perbandingan nilai Before → After...</span>
          </div>
        ) : isError || !data ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
            <AlertCircle className="w-8 h-8 text-rose-500" />
            <p className="text-xs font-medium">Gagal memuat data historis remedial.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
              Coba Lagi
            </Button>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Summary KPI Strip */}
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white dark:bg-slate-900 shrink-0">
              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                  <Users className="w-3 h-3 text-indigo-500" /> Selesai Remedial
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                  {data.summary.selesai_remedial}
                  <span className="text-xs font-semibold text-slate-400"> / {data.summary.total_peserta}</span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20">
                <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <Award className="w-3 h-3" /> Tuntas (&ge; {data.kktp})
                </div>
                <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5 font-mono">
                  {data.summary.tuntas_count}
                  <span className="text-[11px] font-semibold text-emerald-600/70 ml-1">siswa</span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20">
                <div className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-400 flex items-center gap-1">
                  <ArrowRight className="w-3 h-3" /> Rata-rata Before → After
                </div>
                <div className="text-base font-black text-indigo-800 dark:text-indigo-200 mt-0.5 font-mono flex items-center gap-1.5">
                  <span>{data.summary.avg_before ?? '-'}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{data.summary.avg_after ?? '-'}</span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20">
                <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" /> Rata-rata Kenaikan (Δ)
                </div>
                <div className="text-lg font-black text-amber-800 dark:text-amber-300 mt-0.5 font-mono">
                  {data.summary.avg_delta !== null
                    ? `${data.summary.avg_delta > 0 ? '+' : ''}${data.summary.avg_delta}`
                    : '-'}
                </div>
              </div>
            </div>

            {/* Filters */}
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/40 dark:bg-slate-900/60 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['ALL', `Semua (${data.summary.total_peserta})`],
                    ['TUNTAS', `Tuntas (${data.summary.tuntas_count})`],
                    ['BELUM_TUNTAS', `Belum Tuntas (${data.summary.belum_tuntas_count})`],
                    ['BELUM_KERJA', `Belum Selesai (${data.summary.belum_selesai})`],
                    ['SUSULAN', `Susulan (${data.summary.susulan_count})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStatusFilter(id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      statusFilter === id
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {kelasOptions.length > 1 && (
                  <select
                    value={kelasFilter}
                    onChange={(e) => setKelasFilter(e.target.value)}
                    className="h-8 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium"
                  >
                    <option value="ALL">Semua Kelas</option>
                    {kelasOptions.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama / NIS..."
                    className="h-8 pl-8 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 w-44"
                  />
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 z-10">
                  <tr>
                    <th className="py-2.5 px-3 text-center w-10">No</th>
                    <th className="py-2.5 px-3">Siswa &amp; Kelas</th>
                    <th className="py-2.5 px-3 text-center">Before (Utama)</th>
                    <th className="py-2.5 px-3 text-center">Murni Remedial</th>
                    <th className="py-2.5 px-3 text-center">Selisih (Δ)</th>
                    <th className="py-2.5 px-3 text-center">Nilai Final</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Tidak ada data siswa yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((r, idx) => (
                      <tr key={r.siswa_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">{r.nama_siswa}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                            <span className="font-mono">{r.nis}</span>
                            <span>•</span>
                            <span className="font-semibold text-indigo-600 dark:text-indigo-400">{r.nama_kelas}</span>
                            {r.is_susulan && (
                              <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300 text-[9.5px] font-bold">
                                SUSULAN
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold">
                          {r.before_score !== null ? (
                            <span className={r.before_score < data.kktp ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}>
                              {r.before_score}
                            </span>
                          ) : (
                            <span className="text-[10px] font-sans font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                              Belum Ikut
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold">
                          {r.after_raw_score !== null ? (
                            <div className="flex flex-col items-center leading-tight">
                              <span
                                className={
                                  r.after_raw_score >= data.kktp
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {r.after_raw_score}
                              </span>
                              {r.jumlah_benar !== null && r.jumlah_salah !== null && (
                                <span className="text-[9.5px] font-sans font-medium text-slate-400">
                                  {r.jumlah_benar}B / {r.jumlah_salah}S
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] font-sans font-semibold text-slate-400 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {r.after_status === 'IN_PROGRESS' ? 'Mengerjakan' : 'Belum'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold">
                          {r.delta !== null ? (
                            <span
                              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] ${
                                r.delta > 0
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : r.delta < 0
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {r.delta > 0 ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : r.delta < 0 ? (
                                <TrendingDown className="w-3 h-3" />
                              ) : (
                                <Minus className="w-3 h-3" />
                              )}
                              {r.delta > 0 ? `+${r.delta}` : r.delta}
                            </span>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-black text-sm text-indigo-700 dark:text-indigo-300">
                          {r.final_score !== null ? (
                            <div className="flex flex-col items-center leading-tight">
                              <span>{r.final_score}</span>
                              {!r.is_susulan &&
                                r.after_raw_score !== null &&
                                r.after_raw_score !== r.final_score && (
                                  <span
                                    className="text-[9px] font-sans font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300"
                                    title={`Disesuaikan dari skor murni ${r.after_raw_score} sesuai kebijakan ${policyLabel(data.score_policy)}`}
                                  >
                                    {data.score_policy === 'max_kktp' ? 'KKTP' : 'Kebijakan'}
                                  </span>
                                )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.after_score === null ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              <Clock className="w-3 h-3" /> Menunggu
                            </span>
                          ) : r.is_tuntas ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" /> Tuntas
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              <AlertCircle className="w-3 h-3" /> Belum Tuntas
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
