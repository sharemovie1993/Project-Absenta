import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Calendar,
  Copy,
  Users,
  BookOpen,
  Layers,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { attendanceStagingApi } from '@/api/attendance-staging.api';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { KbmGuruBackfillProgressPanel } from './KbmGuruBackfillProgressPanel';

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

function formatShortDateTime(iso: string | null): string {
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

type ProgressTabMode = 'SISWA_BY_GURU' | 'GURU_BY_KURIKULUM';

interface KbmBackfillProgressViewProps {
  onOpenGuruBackfill?: () => void;
}

export const KbmBackfillProgressView: React.FC<KbmBackfillProgressViewProps> = React.memo(({ onOpenGuruBackfill }) => {
  const [tabMode, setTabMode] = useState<ProgressTabMode>('SISWA_BY_GURU');
  const initialRange = useMemo(() => computePresetDates('1S'), []);
  const [preset, setPreset] = useState<RangePreset>('1S');
  const [startDate, setStartDate] = useState<string>(initialRange.start);
  const [endDate, setEndDate] = useState<string>(initialRange.end);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [expandedGuruIds, setExpandedGuruIds] = useState<Record<string, boolean>>({});

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['kbm-backfill-progress', startDate, endDate],
    queryFn: () =>
      attendanceStagingApi.getKbmBackfillProgress({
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

  const toggleExpand = (guruId: string) => {
    setExpandedGuruIds((prev) => ({ ...prev, [guruId]: !prev[guruId] }));
  };

  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTeacher =
          t.nama_guru.toLowerCase().includes(q) ||
          (t.nip && t.nip.toLowerCase().includes(q));
        const matchAssignment = t.assignments.some(
          (a) =>
            a.kelas_nama.toLowerCase().includes(q) ||
            a.mapel_nama.toLowerCase().includes(q)
        );
        return matchTeacher || matchAssignment;
      }
      return true;
    });
  }, [teachers, statusFilter, search]);

  const handleCopyPendingList = async () => {
    const pending = teachers.filter((t) => t.status !== 'COMPLETE');
    if (pending.length === 0) {
      toast.success('Semua guru sudah mencapai ≥ 90% kelengkapan KBM!');
      return;
    }
    const header = `*REKAP PROGRES BACKFILL KBM (${summary?.start_date || startDate} s.d. ${summary?.end_date || endDate})*\n`;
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

  return (
    <div className="space-y-4">
      {/* Sub-Tab Selector: Presensi Siswa (oleh Guru) vs Kehadiran Guru (oleh Kurikulum) */}
      <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
        <button
          type="button"
          onClick={() => setTabMode('SISWA_BY_GURU')}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer',
            tabMode === 'SISWA_BY_GURU'
              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
          )}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Presensi Siswa (oleh Guru)</span>
        </button>
        <button
          type="button"
          onClick={() => setTabMode('GURU_BY_KURIKULUM')}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer',
            tabMode === 'GURU_BY_KURIKULUM'
              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
          )}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Kehadiran Guru (oleh Kurikulum)</span>
        </button>
      </div>

      {tabMode === 'GURU_BY_KURIKULUM' ? (
        <KbmGuruBackfillProgressPanel onOpenGuruBackfill={onOpenGuruBackfill} />
      ) : (
        <>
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
              title="Salin daftar guru yang progresnya belum ≥ 90% untuk dikirim ke grup WA"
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
            <span>Progres KBM Sekolah</span>
            <Layers className="w-3.5 h-3.5 text-indigo-500" />
          </div>
          <div className="mt-1 text-2xl font-black text-indigo-600 dark:text-indigo-400">
            {summary?.overall_progress_pct ?? 0}%
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
            {summary?.total_filled_sessions ?? 0} / {summary?.total_expected_sessions ?? 0} sesi ({summary?.total_backfill_sessions ?? 0} backfill)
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
            <span>Selesai (≥ 90%)</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {summary?.complete_teachers ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
            dari {summary?.total_teachers ?? 0} guru aktif
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('IN_PROGRESS')}
          className={cn(
            'text-left rounded-2xl p-3.5 border bg-white dark:bg-slate-900 transition-all cursor-pointer',
            statusFilter === 'IN_PROGRESS'
              ? 'border-amber-400 ring-2 ring-amber-500/20'
              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
          )}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Proses Sebagian</span>
            <Clock className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">
            {summary?.in_progress_teachers ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
            Sudah mulai, belum tuntas
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('NOT_STARTED')}
          className={cn(
            'text-left rounded-2xl p-3.5 border bg-white dark:bg-slate-900 transition-all cursor-pointer',
            statusFilter === 'NOT_STARTED'
              ? 'border-rose-400 ring-2 ring-rose-500/20'
              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
          )}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Belum Mulai (0%)</span>
            <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
          </div>
          <div className="mt-1 text-2xl font-black text-rose-600 dark:text-rose-400">
            {summary?.not_started_teachers ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
            Perlu pengingat segera
          </div>
        </button>
      </div>

      {/* Tabel Progres per Guru */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
              Progres Pengisian KBM &amp; Backfill per Guru ({filteredTeachers.length})
            </h3>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari guru, mapel, kelas..."
                className="w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-7 pr-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2 py-6 animate-pulse">
            <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Tidak ada data guru pada filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-2 w-7" />
                  <th className="py-2 pr-3">Nama Guru</th>
                  <th className="py-2 px-2">Rombel × Mapel</th>
                  <th className="py-2 px-2">Terisi / Target</th>
                  <th className="py-2 px-2">Live / Backfill</th>
                  <th className="py-2 px-2 w-40">Progres</th>
                  <th className="py-2 px-2">Terakhir Isi</th>
                  <th className="py-2 pl-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTeachers.map((t) => {
                  const isOpen = !!expandedGuruIds[t.guru_id];
                  const barColor =
                    t.status === 'COMPLETE'
                      ? 'bg-emerald-500'
                      : t.status === 'IN_PROGRESS'
                      ? 'bg-amber-500'
                      : 'bg-rose-500';
                  return (
                    <React.Fragment key={t.guru_id}>
                      <tr
                        onClick={() => toggleExpand(t.guru_id)}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-2.5 pr-1 text-slate-400">
                          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-slate-800 dark:text-slate-100">{t.nama_guru}</div>
                          {t.nip && <div className="text-[10px] text-slate-400 font-mono">{t.nip}</div>}
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-slate-600 dark:text-slate-300">
                          {t.total_assignments} kelas-mapel
                        </td>
                        <td className="py-2.5 px-2 font-bold">
                          <span className="text-slate-800 dark:text-slate-100">{t.filled_sessions}</span>
                          <span className="text-slate-400 font-medium"> / {t.expected_sessions}</span>
                          {t.missing_sessions > 0 && (
                            <span className="ml-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              (-{t.missing_sessions})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-[11px] font-semibold">
                          <span className="text-emerald-600 dark:text-emerald-400">{t.live_sessions} Live</span>
                          <span className="text-slate-300 dark:text-slate-600 mx-1">•</span>
                          <span className="text-indigo-600 dark:text-indigo-400">{t.backfill_sessions} Backfill</span>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={cn('h-full rounded-full transition-all', barColor)}
                                style={{ width: `${Math.min(100, t.progress_pct)}%` }}
                              />
                            </div>
                            <span className="w-10 text-right font-black text-slate-700 dark:text-slate-200">
                              {t.progress_pct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-[11px] text-slate-500">
                          {formatShortDateTime(t.last_filled_at)}
                        </td>
                        <td className="py-2.5 pl-2">
                          <Badge
                            variant={
                              t.status === 'COMPLETE'
                                ? 'success'
                                : t.status === 'IN_PROGRESS'
                                ? 'warning'
                                : 'error'
                            }
                            className="text-[10px] font-bold"
                          >
                            {t.status === 'COMPLETE'
                              ? 'Selesai'
                              : t.status === 'IN_PROGRESS'
                              ? 'Sebagian'
                              : 'Belum Mulai'}
                          </Badge>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50/70 dark:bg-slate-800/30">
                          <td colSpan={8} className="px-4 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                              {t.assignments.map((a) => (
                                <div
                                  key={`${a.kelas_id}-${a.mapel_id}`}
                                  className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-2.5 space-y-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1">
                                        <BookOpen className="w-3 h-3 text-indigo-500 shrink-0" />
                                        <span className="truncate">{a.mapel_nama}</span>
                                      </div>
                                      <div className="text-[11px] text-slate-500 font-semibold">
                                        Kelas {a.kelas_nama}
                                      </div>
                                    </div>
                                    <span
                                      className={cn(
                                        'text-xs font-black shrink-0',
                                        a.progress_pct >= 90
                                          ? 'text-emerald-600'
                                          : a.progress_pct > 0
                                          ? 'text-amber-600'
                                          : 'text-rose-600'
                                      )}
                                    >
                                      {a.progress_pct}%
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className={cn(
                                        'h-full rounded-full',
                                        a.progress_pct >= 90
                                          ? 'bg-emerald-500'
                                          : a.progress_pct > 0
                                          ? 'bg-amber-500'
                                          : 'bg-rose-500'
                                      )}
                                      style={{ width: `${Math.min(100, a.progress_pct)}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-semibold">
                                    <span>
                                      {a.filled_sessions}/{a.expected_sessions} sesi (Live {a.live_sessions} • Backfill {a.backfill_sessions})
                                    </span>
                                    {a.missing_sessions > 0 && (
                                      <span className="text-rose-600 font-bold">-{a.missing_sessions}</span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
});

KbmBackfillProgressView.displayName = 'KbmBackfillProgressView';
