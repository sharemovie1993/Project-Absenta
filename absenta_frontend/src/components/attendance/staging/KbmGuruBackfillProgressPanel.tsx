import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Search,
  Layers,
  ShieldCheck,
  ArrowUpRight,
  Copy,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { attendanceStagingApi } from '@/api/attendance-staging.api';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

type RangePreset = '1M' | '3M' | '1S';
type StatusFilter = 'ALL' | 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE';

function computePresetDates(preset: RangePreset): { start: string; end: string } {
  const now = new Date();
  const wibNow = new Date(now.getTime() + 7 * 3600 * 1000);
  const end = wibNow.toISOString().slice(0, 10);
  const startDate = new Date(`${end}T00:00:00.000Z`);
  const days = preset === '1M' ? 30 : preset === '3M' ? 90 : 150;
  startDate.setUTCDate(startDate.getUTCDate() - days);
  return { start: startDate.toISOString().slice(0, 10), end };
}

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

interface KbmGuruBackfillProgressPanelProps {
  onOpenGuruBackfill?: () => void;
}

export const KbmGuruBackfillProgressPanel: React.FC<KbmGuruBackfillProgressPanelProps> = React.memo(
  ({ onOpenGuruBackfill }) => {
    const initialRange = useMemo(() => computePresetDates('1S'), []);
    const [preset, setPreset] = useState<RangePreset>('1S');
    const [startDate, setStartDate] = useState<string>(initialRange.start);
    const [endDate, setEndDate] = useState<string>(initialRange.end);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
    const [search, setSearch] = useState('');

    const { data: res, isLoading, isFetching, refetch } = useQuery({
      queryKey: ['kbm-guru-backfill-progress', startDate, endDate],
      queryFn: () =>
        attendanceStagingApi.getKbmGuruBackfillProgress({
          start_date: startDate,
          end_date: endDate,
        }),
      staleTime: 60 * 1000,
    });

    const payload = res?.data;
    const summary = payload?.summary;
    const teachers = payload?.teachers || [];

    const handleSelectPreset = (next: RangePreset) => {
      setPreset(next);
      const r = computePresetDates(next);
      setStartDate(r.start);
      setEndDate(r.end);
    };

    const filteredTeachers = useMemo(() => {
      return teachers.filter((t) => {
        if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            t.nama_guru.toLowerCase().includes(q) ||
            (t.nip && t.nip.toLowerCase().includes(q))
          );
        }
        return true;
      });
    }, [teachers, statusFilter, search]);

    const handleCopyPendingList = async () => {
      const pending = teachers.filter((t) => t.status !== 'COMPLETE');
      if (pending.length === 0) {
        toast.success('Semua guru sudah lengkap (≥ 90%) realisasi & backfill-nya!');
        return;
      }
      const header = `*REKAP PROGRES KEHADIRAN GURU KBM (${summary?.start_date || startDate} s.d. ${summary?.end_date || endDate})*\n`;
      const lines = pending.map(
        (t, idx) =>
          `${idx + 1}. ${t.nama_guru} — ${t.progress_pct}% (${t.filled_sessions}/${t.expected_sessions} sesi, kurang ${t.missing_sessions} sesi)`
      );
      try {
        await navigator.clipboard.writeText(`${header}\n${lines.join('\n')}`);
        toast.success(`Daftar ${pending.length} guru belum lengkap disalin ke clipboard`);
      } catch {
        toast.error('Gagal menyalin ke clipboard');
      }
    };

    const belumLengkapCount = (summary?.in_progress_teachers ?? 0) + (summary?.not_started_teachers ?? 0);

    return (
      <div className="space-y-4">
        {/* Filter & Rentang Tanggal */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 shadow-2xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 mr-1">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                Rentang:
              </span>
              {(
                [
                  { id: '1M', label: '1 Bulan' },
                  { id: '3M', label: '3 Bulan' },
                  { id: '1S', label: '1 Semester' },
                ] as Array<{ id: RangePreset; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectPreset(opt.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                    preset === opt.id
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  {opt.label}
                </button>
              ))}

              <div className="flex items-center gap-1.5 ml-1">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                />
                <span className="text-xs text-slate-400">–</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="sm"
                variant="outline"
                onClick={handleCopyPendingList}
                disabled={isLoading || teachers.length === 0}
                className="h-8 px-2.5 text-xs font-bold rounded-lg gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Belum Lengkap</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => refetch()}
                disabled={isFetching}
                className="h-8 px-2.5 text-xs font-bold rounded-lg gap-1.5"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
                <span>Segarkan</span>
              </Button>
              {onOpenGuruBackfill && (
                <Button
                  size="sm"
                  onClick={onOpenGuruBackfill}
                  className="h-8 px-3 text-xs font-bold rounded-lg gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <span>Buka Backfill Guru</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* 4 Kartu KPI */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={cn(
              'text-left rounded-2xl p-3.5 border bg-white dark:bg-slate-900 transition-all cursor-pointer',
              statusFilter === 'ALL'
                ? 'border-indigo-400 ring-2 ring-indigo-500/20'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
            )}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Cakupan Hari & Sesi Guru</span>
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
            </div>
            <div className="mt-1 text-2xl font-black text-indigo-600 dark:text-indigo-400">
              {summary?.overall_progress_pct ?? 0}%
            </div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
              {summary?.filled_days ?? 0}/{summary?.total_effective_days ?? 0} hari penuh •{' '}
              {summary?.total_filled_sessions ?? 0}/{summary?.total_expected_sessions ?? 0} sesi
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('COMPLETE')}
            className={cn(
              'text-left rounded-2xl p-3.5 border bg-white dark:bg-slate-900 transition-all cursor-pointer',
              statusFilter === 'COMPLETE'
                ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
            )}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Live vs Backfill Kurikulum</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <div className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {summary?.total_filled_jp ?? 0} <span className="text-sm font-bold text-slate-400">/ {summary?.total_expected_jp ?? 0} JP</span>
            </div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
              <span className="text-emerald-600 dark:text-emerald-400">{summary?.total_live_sessions ?? 0} Live</span> •{' '}
              <span className="text-sky-600 dark:text-sky-400">{summary?.total_backfill_siswa_sessions ?? 0} BF Siswa</span> •{' '}
              <span className="text-indigo-600 dark:text-indigo-400">{summary?.total_backfill_sessions ?? 0} BF Kurikulum</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'IN_PROGRESS' ? 'NOT_STARTED' : 'IN_PROGRESS')}
            className={cn(
              'text-left rounded-2xl p-3.5 border bg-white dark:bg-slate-900 transition-all cursor-pointer',
              statusFilter === 'IN_PROGRESS' || statusFilter === 'NOT_STARTED'
                ? 'border-amber-400 ring-2 ring-amber-500/20'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
            )}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Guru Belum Lengkap</span>
              <Clock className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <div className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">
              {belumLengkapCount}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
              {summary?.complete_teachers ?? 0} selesai • {summary?.not_started_teachers ?? 0} kosong (0%)
            </div>
          </button>

          <div className="rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Non-Hadir & Audit Input</span>
              <ShieldCheck className="w-3.5 h-3.5 text-rose-500" />
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs font-extrabold flex-wrap">
              <span className="text-amber-600">S:{summary?.status_breakdown?.SAKIT ?? 0}</span>
              <span className="text-sky-600">I:{summary?.status_breakdown?.IZIN ?? 0}</span>
              <span className="text-rose-600">A:{summary?.status_breakdown?.ALPA ?? 0}</span>
              <span className="text-violet-600">D:{summary?.status_breakdown?.DISPEN ?? 0}</span>
            </div>
            <div className="mt-1 text-[11px] font-medium text-slate-500 truncate">
              {summary?.last_backfill_at
                ? `Terakhir: ${formatShortDate(summary.last_backfill_at)}${summary.last_backfill_by ? ` (${summary.last_backfill_by})` : ''}`
                : 'Belum ada riwayat backfill'}
            </div>
          </div>
        </div>

        {/* Tabel Progres per Guru */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
          <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                Progres Kehadiran & Backfill Guru ({filteredTeachers.length})
              </h3>
              {statusFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama guru atau NIP..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="p-8 text-center text-xs font-semibold text-slate-500">
              Memuat data progres kehadiran guru...
            </div>
          ) : filteredTeachers.length === 0 ? (
            <div className="p-8 text-center text-xs font-semibold text-slate-500">
              <AlertCircle className="w-5 h-5 mx-auto mb-1.5 text-slate-400" />
              Tidak ada data guru yang cocok pada filter ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Nama Guru</th>
                    <th className="py-2.5 px-3">Hari Terisi</th>
                    <th className="py-2.5 px-3">Sesi / JP</th>
                    <th className="py-2.5 px-3">Sumber (Live / BF Siswa / BF Kurikulum)</th>
                    <th className="py-2.5 px-3">Non-Hadir</th>
                    <th className="py-2.5 px-3 min-w-[130px]">Progres</th>
                    <th className="py-2.5 px-3">Terakhir Isi</th>
                    <th className="py-2.5 px-3">Status</th>
                    {onOpenGuruBackfill && <th className="py-2.5 px-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredTeachers.map((t) => (
                    <tr
                      key={t.guru_id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{t.nama_guru}</div>
                        {t.nip && <div className="text-[10px] text-slate-400 font-medium">{t.nip}</div>}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300">
                        {t.filled_days}/{t.expected_days} hr
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-800 dark:text-slate-100">
                          {t.filled_sessions}/{t.expected_sessions}
                          {t.missing_sessions > 0 && (
                            <span className="ml-1 text-[10px] text-rose-500">(-{t.missing_sessions})</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {t.filled_jp}/{t.expected_jp} JP
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-semibold whitespace-nowrap">
                        <span className="text-emerald-600 dark:text-emerald-400">{t.live_sessions} Live</span>
                        <span className="text-slate-300 mx-1">•</span>
                        <span className="text-sky-600 dark:text-sky-400" title="Sesi backfill presensi siswa oleh guru (belum ada catatan Kurikulum di AbsenGuru)">
                          {t.backfill_siswa_sessions} Siswa
                        </span>
                        <span className="text-slate-300 mx-1">•</span>
                        <span className="text-indigo-600 dark:text-indigo-400" title="Catatan manual keberadaan guru oleh Kurikulum (AbsenGuru)">
                          {t.backfill_sessions} Kurikulum
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-bold">
                        {t.non_hadir.SAKIT + t.non_hadir.IZIN + t.non_hadir.ALPA + t.non_hadir.DISPEN === 0 ? (
                          <span className="text-slate-400 font-normal">–</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            {t.non_hadir.SAKIT > 0 && <span className="text-amber-600">S:{t.non_hadir.SAKIT}</span>}
                            {t.non_hadir.IZIN > 0 && <span className="text-sky-600">I:{t.non_hadir.IZIN}</span>}
                            {t.non_hadir.ALPA > 0 && <span className="text-rose-600">A:{t.non_hadir.ALPA}</span>}
                            {t.non_hadir.DISPEN > 0 && <span className="text-violet-600">D:{t.non_hadir.DISPEN}</span>}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all',
                                t.status === 'COMPLETE'
                                  ? 'bg-emerald-500'
                                  : t.status === 'IN_PROGRESS'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-400'
                              )}
                              style={{ width: `${Math.min(100, t.progress_pct)}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-extrabold text-[11px] text-slate-700 dark:text-slate-200">
                            {t.progress_pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-500">
                        {formatShortDate(t.last_filled_at)}
                      </td>
                      <td className="py-2.5 px-3">
                        {t.status === 'COMPLETE' ? (
                          <Badge variant="success" className="text-[10px]">Lengkap</Badge>
                        ) : t.status === 'IN_PROGRESS' ? (
                          <Badge variant="warning" className="text-[10px]">Sebagian</Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[10px]">Kosong</Badge>
                        )}
                      </td>
                      {onOpenGuruBackfill && (
                        <td className="py-2.5 px-3 text-right">
                          {t.missing_sessions > 0 ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={onOpenGuruBackfill}
                              className="h-7 px-2 text-[11px] font-bold rounded-lg"
                            >
                              Lengkapi
                            </Button>
                          ) : (
                            <span className="text-[10px] text-emerald-600 font-bold">✓</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }
);
