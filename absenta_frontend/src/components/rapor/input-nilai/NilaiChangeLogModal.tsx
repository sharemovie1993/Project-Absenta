import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, ArrowRight, RefreshCw, Search, ShieldAlert, Sparkles, CheckCircle2 } from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import { raporApi, type NilaiChangeLogItem } from '@/api/rapor.api';
import { cn } from '@/lib/utils';

export interface NilaiChangeLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  mapelId?: string;
  kelasLabel?: string;
  mapelLabel?: string;
}

const KOMPONEN_LABELS: Record<string, string> = {
  sumatif_1: 'Sumatif 1',
  sumatif_2: 'Sumatif 2',
  sumatif_3: 'Sumatif 3',
  sumatif_4: 'Sumatif 4',
  sumatif_5: 'Sumatif 5',
  sumatif_6: 'Sumatif 6',
  nilai_akhir_sumatif: 'Nilai Akhir Sumatif',
  nilai_rapor_final: 'Nilai Rapor Final',
  capaian_kompetensi: 'Capaian Kompetensi',
  nilai: 'Nilai',
};

const JENIS_BADGE: Record<string, { label: string; className: string }> = {
  REMEDIAL_PASCA_SEMESTER: {
    label: 'Perbaikan Pasca-Semester',
    className: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  REVISI_PASCA_KUNCI: {
    label: 'Revisi Pasca-Kunci',
    className: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  REGULER: {
    label: 'Reguler',
    className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export const NilaiChangeLogModal: React.FC<NilaiChangeLogModalProps> = ({
  isOpen,
  onClose,
  tahunPelajaranId,
  semesterId,
  kelasId,
  mapelId,
  kelasLabel,
  mapelLabel,
}) => {
  const [search, setSearch] = useState('');
  const [jenisFilter, setJenisFilter] = useState<string>('ALL');

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['nilai-change-logs', tahunPelajaranId, semesterId, kelasId, mapelId],
    queryFn: () =>
      raporApi.getChangeLogs({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        kelas_id: kelasId,
        mapel_id: mapelId,
        limit: 200,
      }),
    enabled: isOpen && Boolean(tahunPelajaranId),
  });

  const logs: NilaiChangeLogItem[] = useMemo(() => data?.data || [], [data?.data]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((item) => {
      if (jenisFilter !== 'ALL' && item.jenis_perubahan !== jenisFilter) return false;
      if (!q) return true;
      return (
        item.nama_siswa.toLowerCase().includes(q) ||
        item.nis.toLowerCase().includes(q) ||
        item.changed_by_name.toLowerCase().includes(q) ||
        (KOMPONEN_LABELS[item.komponen] || item.komponen).toLowerCase().includes(q) ||
        (item.alasan || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, jenisFilter]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="4xl" className="p-0 overflow-hidden rounded-2xl">
      <div className="flex flex-col max-h-[85vh] bg-white dark:bg-slate-900">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Riwayat Perubahan Nilai
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {mapelLabel ? `${mapelLabel}` : 'Semua Mapel'}
                {kelasLabel ? ` • Kelas ${kelasLabel}` : ''}
                {' • '}Jejak audit otomatis perubahan nilai siswa
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8 px-2.5 text-xs"
          >
            <RefreshCw className={cn('w-3.5 h-3.5 mr-1', isFetching && 'animate-spin')} />
            Muat Ulang
          </Button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari siswa, NIS, pengubah, komponen, atau alasan..."
              className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>
          <select
            value={jenisFilter}
            onChange={(e) => setJenisFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Semua Jenis Perubahan</option>
            <option value="REMEDIAL_PASCA_SEMESTER">Perbaikan Pasca-Semester</option>
            <option value="REVISI_PASCA_KUNCI">Revisi Pasca-Kunci</option>
            <option value="REGULER">Reguler</option>
          </select>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-slate-400">Memuat riwayat perubahan nilai...</div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Belum ada riwayat perubahan nilai yang tercatat
              </p>
              <p className="text-[11px] text-slate-400">
                Setiap perubahan angka atau capaian kompetensi pada form nilai akan otomatis tercatat di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredLogs.map((log) => {
                const badge = JENIS_BADGE[log.jenis_perubahan] || JENIS_BADGE.REGULER;
                const compLabel = KOMPONEN_LABELS[log.komponen] || log.komponen;
                const formattedTime = new Date(log.created_at).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {log.nama_siswa}
                        </span>
                        <span className="text-[10.5px] font-mono text-slate-400">({log.nis})</span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                          {compLabel}
                        </span>
                        <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-md border', badge.className)}>
                          {log.jenis_perubahan === 'REMEDIAL_PASCA_SEMESTER' && (
                            <Sparkles className="w-2.5 h-2.5 inline mr-1" />
                          )}
                          {log.jenis_perubahan === 'REVISI_PASCA_KUNCI' && (
                            <ShieldAlert className="w-2.5 h-2.5 inline mr-1" />
                          )}
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[11px] max-w-[220px] truncate">
                          {log.nilai_lama ?? 'Kosong'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[11px] max-w-[220px] truncate">
                          {log.nilai_baru ?? 'Kosong'}
                        </span>
                      </div>

                      {log.alasan && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                          Alasan: {log.alasan}
                        </p>
                      )}
                    </div>

                    <div className="text-left sm:text-right shrink-0 text-[10.5px] text-slate-500 dark:text-slate-400 space-y-0.5">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        {log.changed_by_name}
                      </div>
                      <div>{formattedTime}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Menampilkan {filteredLogs.length} dari {logs.length} catatan perubahan
          </span>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
};
