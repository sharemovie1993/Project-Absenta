import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ScanSearch,
  RefreshCw,
  ArrowUpRight,
  Database,
} from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import {
  getTahunPelajaranReflection,
  type TahunPelajaranReflectionItem,
} from '@/api/academic/tahunPelajaran.api';
import type { TahunPelajaran } from '@/types/academic';
import { cn } from '@/lib/utils';

export interface TahunPelajaranReflectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTahunPelajaran: TahunPelajaran | null;
  allTahunPelajarans?: TahunPelajaran[];
}

const CATEGORY_META: Record<
  TahunPelajaranReflectionItem['category'],
  { title: string; order: number }
> = {
  STRUKTUR: { title: 'Struktur & Kelembagaan', order: 1 },
  KURIKULUM: { title: 'Kurikulum & Pembelajaran', order: 2 },
  OPERASIONAL: { title: 'Operasional & Presensi', order: 3 },
  PENILAIAN: { title: 'Penilaian, Rapor & Pleno', order: 4 },
};

export const TahunPelajaranReflectionModal: React.FC<TahunPelajaranReflectionModalProps> = ({
  isOpen,
  onClose,
  initialTahunPelajaran,
  allTahunPelajarans = [],
}) => {
  const navigate = useNavigate();
  const [selectedTpId, setSelectedTpId] = useState<string>(initialTahunPelajaran?.id || '');
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');

  useEffect(() => {
    if (isOpen && initialTahunPelajaran?.id) {
      setSelectedTpId(initialTahunPelajaran.id);
      setSelectedSemesterId('');
    }
  }, [isOpen, initialTahunPelajaran?.id]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['tahun-pelajaran-reflection', selectedTpId, selectedSemesterId],
    queryFn: () => getTahunPelajaranReflection(selectedTpId, selectedSemesterId || undefined),
    enabled: isOpen && Boolean(selectedTpId),
  });

  const groupedItems = useMemo(() => {
    const groups: Record<string, TahunPelajaranReflectionItem[]> = {};
    (data?.items || []).forEach((item) => {
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    });
    return Object.entries(groups).sort(
      ([a], [b]) =>
        (CATEGORY_META[a as TahunPelajaranReflectionItem['category']]?.order ?? 99) -
        (CATEGORY_META[b as TahunPelajaranReflectionItem['category']]?.order ?? 99)
    );
  }, [data?.items]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="4xl"
      title="Refleksi Kelengkapan Data Tahun Pelajaran"
      description="Posisikan diri pada suatu Tahun Pelajaran untuk melihat data apa saja yang sudah tersedia vs belum ada."
    >
      <div className="flex flex-col max-h-[82vh] bg-white dark:bg-slate-900">
        {/* Toolbar Pemilih Tapel & Semester */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            {allTahunPelajarans.length > 0 && (
              <select
                value={selectedTpId}
                onChange={(e) => {
                  setSelectedTpId(e.target.value);
                  setSelectedSemesterId('');
                }}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100"
              >
                {allTahunPelajarans.map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.tahun} {tp.is_active ? '• Aktif' : '• Arsip'}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedSemesterId}
              onChange={(e) => setSelectedSemesterId(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="">Semua Semester (Tapel Penuh)</option>
              {(data?.semesters || []).map((s) => (
                <option key={s.id} value={s.id}>
                  Semester {s.nama_semester} {s.is_active ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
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
            Segarkan
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Menganalisis kelengkapan data Tahun Pelajaran...
            </div>
          ) : data ? (
            <>
              {/* Ringkasan */}
              <div
                className={cn(
                  'p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                  data.summary.is_backfill_mode
                    ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60'
                    : data.summary.missing_count === 0
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                )}
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={cn(
                      'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                      data.summary.is_backfill_mode
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
                        : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300'
                    )}
                  >
                    {data.summary.is_backfill_mode ? (
                      <Database className="w-4 h-4" />
                    ) : (
                      <ScanSearch className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Tahun Pelajaran {data.tahun_pelajaran.tahun}{' '}
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 ml-1">
                        {data.tahun_pelajaran.is_active ? 'Aktif' : 'Arsip'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {data.summary.headline}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-2 text-xs font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {data.summary.available_count} Ada
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                    {data.summary.missing_count} Kosong
                  </span>
                </div>
              </div>

              {/* Daftar Kategori */}
              <div className="space-y-4">
                {groupedItems.map(([categoryKey, catItems]) => {
                  const meta =
                    CATEGORY_META[categoryKey as TahunPelajaranReflectionItem['category']];
                  return (
                    <div key={categoryKey} className="space-y-2">
                      <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {meta?.title || categoryKey}
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {catItems.map((item) => {
                          const isAda = item.status === 'ADA';
                          const isSebagian = item.status === 'SEBAGIAN';
                          return (
                            <div
                              key={item.key}
                              className={cn(
                                'p-3 rounded-xl border flex items-start justify-between gap-2.5 transition-colors',
                                isAda
                                  ? 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
                                  : isSebagian
                                  ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-200/80 dark:border-amber-800/50'
                                  : 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200/70 dark:border-rose-900/40'
                              )}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                {isAda ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                ) : isSebagian ? (
                                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                      {item.label}
                                    </span>
                                    <span
                                      className={cn(
                                        'text-[9.5px] font-bold px-1.5 py-0.5 rounded',
                                        isAda
                                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                          : isSebagian
                                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                      )}
                                    >
                                      {isAda
                                        ? `Ada (${item.count.toLocaleString('id-ID')})`
                                        : isSebagian
                                        ? `Sebagian (${item.count.toLocaleString('id-ID')})`
                                        : 'Tidak Ada'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {item.detail}
                                  </p>
                                </div>
                              </div>

                              {item.actionPath && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    navigate(item.actionPath!);
                                  }}
                                  title="Buka modul terkait"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors shrink-0"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
};
