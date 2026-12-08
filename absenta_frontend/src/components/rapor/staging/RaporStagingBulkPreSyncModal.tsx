import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Users,
  RefreshCw,
  Layers,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { RaporBulkPreSyncReport, RaporBulkPreSyncSheetItem } from '@/api/rapor.api';

export interface RaporStagingBulkPreSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: RaporBulkPreSyncReport | null;
  isLoading: boolean;
  isSyncing: boolean;
  onConfirmBulkSync: (payload: {
    ids: string[];
    autoProvisionStudents: boolean;
    customMapelMappings: Record<string, Record<string, string>>;
  }) => void;
}

export const RaporStagingBulkPreSyncModal: React.FC<RaporStagingBulkPreSyncModalProps> = React.memo(
  function RaporStagingBulkPreSyncModal({
    isOpen,
    onClose,
    report,
    isLoading,
    isSyncing,
    onConfirmBulkSync,
  }) {
    const [mappingsBySheet, setMappingsBySheet] = useState<Record<string, Record<string, string>>>({});
    const [autoProvision, setAutoProvision] = useState(true);
    const [expandedSheetIds, setExpandedSheetIds] = useState<Set<string>>(new Set());
    const [filterTab, setFilterTab] = useState<'ATTENTION' | 'ALL'>('ATTENTION');

    // Inisialisasi state pemetaan mapel & ekspansi baris ketika report siap
    useEffect(() => {
      if (!report) {
        setMappingsBySheet({});
        setExpandedSheetIds(new Set());
        return;
      }

      const initialMappings: Record<string, Record<string, string>> = {};
      const autoExpanded = new Set<string>();
      let hasAnyIssue = false;

      for (const sheet of report.sheets) {
        initialMappings[sheet.stagingId] = { ...(sheet.suggestedMapping || {}) };
        if (!sheet.canSync || sheet.subjectSlots.unmatchedCount > 0) {
          autoExpanded.add(sheet.stagingId);
          hasAnyIssue = true;
        }
      }

      setMappingsBySheet(initialMappings);
      setExpandedSheetIds(autoExpanded);
      setFilterTab(hasAnyIssue ? 'ATTENTION' : 'ALL');
    }, [report]);

    const handleMapelChange = useCallback((stagingId: string, rawName: string, targetMapelId: string) => {
      setMappingsBySheet((prev) => ({
        ...prev,
        [stagingId]: {
          ...(prev[stagingId] || {}),
          [rawName]: targetMapelId,
        },
      }));
    }, []);

    const toggleExpandSheet = useCallback((stagingId: string) => {
      setExpandedSheetIds((prev) => {
        const next = new Set(prev);
        if (next.has(stagingId)) {
          next.delete(stagingId);
        } else {
          next.add(stagingId);
        }
        return next;
      });
    }, []);

    const getSheetSubjects = useCallback((sheet: RaporBulkPreSyncSheetItem): string[] => {
      const set = new Set<string>();
      sheet.subjectSlots.matched.forEach((m) => set.add(m.raw));
      sheet.subjectSlots.unmatched.forEach((u) => set.add(u));
      return Array.from(set);
    }, []);

    const stats = useMemo(() => {
      if (!report) {
        return {
          totalMatchedSubjects: 0,
          remainingUnmappedSubjects: 0,
          attentionCount: 0,
          syncableIds: [] as string[],
        };
      }

      let totalMatchedSubjects = 0;
      let remainingUnmappedSubjects = 0;
      let attentionCount = 0;
      const syncableIds: string[] = [];

      for (const sheet of report.sheets) {
        if (sheet.canSync) syncableIds.push(sheet.stagingId);
        const subjects = getSheetSubjects(sheet);
        const currentMap = mappingsBySheet[sheet.stagingId] || {};

        let sheetUnmapped = 0;
        for (const sub of subjects) {
          if (currentMap[sub] && currentMap[sub] !== '') {
            totalMatchedSubjects++;
          } else {
            sheetUnmapped++;
            remainingUnmappedSubjects++;
          }
        }

        if (!sheet.canSync || sheetUnmapped > 0) {
          attentionCount++;
        }
      }

      return {
        totalMatchedSubjects,
        remainingUnmappedSubjects,
        attentionCount,
        syncableIds,
      };
    }, [report, mappingsBySheet, getSheetSubjects]);

    const visibleSheets = useMemo(() => {
      if (!report) return [];
      if (filterTab === 'ALL') return report.sheets;

      return report.sheets.filter((sheet) => {
        if (!sheet.canSync) return true;
        const subjects = getSheetSubjects(sheet);
        const currentMap = mappingsBySheet[sheet.stagingId] || {};
        return subjects.some((sub) => !currentMap[sub] || currentMap[sub] === '');
      });
    }, [report, filterTab, mappingsBySheet, getSheetSubjects]);

    const handleConfirm = useCallback(() => {
      if (!report || stats.syncableIds.length === 0) return;

      const filteredMappings: Record<string, Record<string, string>> = {};
      for (const id of stats.syncableIds) {
        if (mappingsBySheet[id]) {
          filteredMappings[id] = mappingsBySheet[id];
        }
      }

      onConfirmBulkSync({
        ids: stats.syncableIds,
        autoProvisionStudents: autoProvision,
        customMapelMappings: filteredMappings,
      });
    }, [report, stats.syncableIds, mappingsBySheet, autoProvision, onConfirmBulkSync]);

    if (!isOpen) return null;

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="2xl"
        title={
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-indigo-600 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block truncate font-bold text-slate-900 dark:text-slate-100">
                Pemeriksaan Pemetaan Mapel & Kesiapan Bulk Sync
              </span>
              <span className="block text-[11px] font-normal text-slate-500">
                Audit otomatis pemetaan mata pelajaran dan slot akademik sebelum sinkronisasi massal
              </span>
            </div>
          </div>
        }
      >
        <div className="p-4 sm:p-6 pt-2 space-y-4 w-full max-w-full min-w-0 text-xs">
          {isLoading ? (
            <div className="p-10 text-center space-y-2">
              <div className="inline-block w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-slate-500 font-medium">
                Memeriksa pemetaan mata pelajaran & slot akademik seluruh rombel terpilih...
              </p>
            </div>
          ) : !report ? (
            <div className="p-6 text-center text-slate-500">
              Gagal memuat laporan pemeriksaan kesiapan bulk sync.
            </div>
          ) : (
            <>
              {/* ── 4 Kartu Ringkasan Eksekutif ── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                    <Layers size={12} className="text-indigo-500" />
                    <span>Rombel Siap</span>
                  </div>
                  <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                    {report.readySheetsCount} / {report.totalSheets}
                  </p>
                  {report.blockedSheetsCount > 0 && (
                    <span className="text-[10px] text-rose-600 font-medium">
                      {report.blockedSheetsCount} slot belum siap
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 size={12} />
                    <span>Mapel Cocok</span>
                  </div>
                  <p className="mt-1 text-base font-bold text-emerald-700 dark:text-emerald-300">
                    {stats.totalMatchedSubjects}
                  </p>
                  <span className="text-[10px] text-emerald-600/80">Terpetakan / Diabaikan</span>
                </div>

                <div
                  className={cn(
                    'p-3 rounded-2xl border',
                    stats.remainingUnmappedSubjects > 0
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60'
                      : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-800/40'
                  )}
                >
                  <div
                    className={cn(
                      'flex items-center gap-1.5 text-[10px] font-semibold',
                      stats.remainingUnmappedSubjects > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    )}
                  >
                    <BookOpen size={12} />
                    <span>Mapel Unmapped</span>
                  </div>
                  <p
                    className={cn(
                      'mt-1 text-base font-bold',
                      stats.remainingUnmappedSubjects > 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    )}
                  >
                    {stats.remainingUnmappedSubjects}
                  </p>
                  <span className="text-[10px] text-slate-500">
                    {stats.remainingUnmappedSubjects > 0 ? 'Perlu dipilih manual' : 'Semua cocok'}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                    <Users size={12} className="text-sky-500" />
                    <span>Siswa Baru</span>
                  </div>
                  <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                    {report.totalUnmatchedStudents}
                  </p>
                  <span className="text-[10px] text-slate-500">Belum di master siswa</span>
                </div>
              </div>

              {/* ── Banner Status Keseluruhan ── */}
              {stats.remainingUnmappedSubjects === 0 && report.blockedSheetsCount === 0 ? (
                <div className="p-3 rounded-2xl border bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                  <p className="text-[11px] font-medium">
                    Seluruh mata pelajaran dan slot akademik di <strong>{report.totalSheets} rombel</strong> sudah
                    terpetakan otomatis dan siap disinkronkan!
                  </p>
                </div>
              ) : (
                <div className="p-3 rounded-2xl border bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-relaxed">
                    <p className="font-bold">Ditemukan Rombel / Mapel yang Memerlukan Perhatian</p>
                    <p className="opacity-90">
                      {stats.remainingUnmappedSubjects > 0 &&
                        `${stats.remainingUnmappedSubjects} kolom mata pelajaran belum cocok dengan master mapel dan akan dilewati bila tidak dipetakan di bawah. `}
                      {report.blockedSheetsCount > 0 &&
                        `${report.blockedSheetsCount} rombel belum memiliki slot Tahun Pelajaran / Semester / Kelas yang sesuai dan akan dikecualikan dari Bulk Sync.`}
                    </p>
                  </div>
                </div>
              )}

              {/* ── Tab Filter Rombel ── */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl gap-1">
                  <button
                    type="button"
                    onClick={() => setFilterTab('ATTENTION')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                      filterTab === 'ATTENTION'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    )}
                  >
                    Perlu Perhatian ({stats.attentionCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab('ALL')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                      filterTab === 'ALL'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    )}
                  >
                    Semua Rombel ({report.totalSheets})
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoProvision}
                    onChange={(e) => setAutoProvision(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Auto-provision siswa baru
                    {(() => {
                      const statuses = Array.from(
                        new Set(
                          report.sheets
                            .filter((s) => s.studentSummary.unmatchedCount > 0 && s.provisionTargetStatus)
                            .map((s) => s.provisionTargetStatus!)
                        )
                      );
                      if (statuses.length === 1) {
                        if (statuses[0] === 'LULUS') return ' (Status: LULUS / Alumni)';
                        if (statuses[0] === 'TIDAK_AKTIF') return ' (Status: TIDAK_AKTIF / Arsip)';
                        if (statuses[0] === 'AKTIF') return ' (Status: AKTIF)';
                      }
                      if (statuses.length > 1) return ` (Status: ${statuses.join(' / ')})`;
                      return ' jika belum ada di master';
                    })()}
                  </span>
                </label>
              </div>

              {/* ── Daftar Rombel & Pemetaan Mapel ── */}
              <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
                {visibleSheets.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 text-[11px]">
                    Tidak ada rombel yang memerlukan perhatian khusus. Semua siap disinkronkan!
                  </div>
                ) : (
                  visibleSheets.map((sheet) => {
                    const isExpanded = expandedSheetIds.has(sheet.stagingId);
                    const subjects = getSheetSubjects(sheet);
                    const currentMap = mappingsBySheet[sheet.stagingId] || {};
                    const unmappedList = subjects.filter((s) => !currentMap[s] || currentMap[s] === '');
                    const mappedSheetCount = subjects.length - unmappedList.length;

                    return (
                      <div
                        key={sheet.stagingId}
                        className={cn(
                          'rounded-2xl border overflow-hidden transition-colors',
                          !sheet.canSync
                            ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50/30 dark:bg-rose-950/10'
                            : unmappedList.length > 0
                            ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/20 dark:bg-amber-950/10'
                            : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleExpandSheet(sheet.stagingId)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isExpanded ? (
                              <ChevronDown size={14} className="text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight size={14} className="text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {sheet.namaKelas}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {sheet.tahunPelajaranNama} · {sheet.semester}
                                </span>
                              </div>
                              {!sheet.canSync && sheet.blockingReasons.length > 0 && (
                                <p className="text-[10px] text-rose-600 mt-0.5 truncate">
                                  {sheet.blockingReasons.join(' • ')}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!sheet.canSync ? (
                              <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-300">
                                <XCircle size={11} className="mr-1" /> Slot Belum Siap
                              </Badge>
                            ) : unmappedList.length > 0 ? (
                              <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50">
                                <AlertTriangle size={11} className="mr-1" /> {unmappedList.length} Mapel Unmapped
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300 bg-emerald-50">
                                <CheckCircle2 size={11} className="mr-1" /> {mappedSheetCount}/{subjects.length} Mapel
                              </Badge>
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="px-3.5 pb-3 pt-1 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2">
                            {subjects.length === 0 ? (
                              <p className="text-[11px] text-slate-500 py-2">
                                Tidak ada kolom mata pelajaran aktif terdeteksi di sheet ini.
                              </p>
                            ) : (
                              subjects.map((subRaw) => {
                                const selectedId = currentMap[subRaw] || '';
                                const isAutoMatched = Boolean(sheet.suggestedMapping[subRaw]);
                                const isResolved = selectedId !== '';

                                return (
                                  <div
                                    key={subRaw}
                                    className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/60"
                                  >
                                    <div className="sm:col-span-5 flex items-center gap-2 min-w-0">
                                      {isResolved ? (
                                        <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                                      ) : (
                                        <AlertTriangle size={13} className="text-amber-600 shrink-0" />
                                      )}
                                      <div className="min-w-0">
                                        <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate">
                                          {subRaw}
                                        </span>
                                        <span
                                          className={cn(
                                            'text-[10px] block',
                                            isAutoMatched
                                              ? 'text-emerald-600'
                                              : isResolved
                                              ? 'text-indigo-600'
                                              : 'text-amber-600 font-medium'
                                          )}
                                        >
                                          {isAutoMatched
                                            ? '✓ Auto-Matched'
                                            : isResolved
                                            ? 'Dipetakan Manual'
                                            : 'Belum Terpetakan'}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="sm:col-span-7">
                                      <select
                                        value={selectedId}
                                        onChange={(e) =>
                                          handleMapelChange(sheet.stagingId, subRaw, e.target.value)
                                        }
                                        className={cn(
                                          'w-full h-8 px-2.5 rounded-xl border text-[11px] bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500',
                                          !isResolved
                                            ? 'border-amber-400 dark:border-amber-700'
                                            : 'border-slate-200 dark:border-slate-700'
                                        )}
                                      >
                                        <option value="">-- Pilih Mapel Tujuan --</option>
                                        <option value="IGNORE">⛔ Abaikan (Jangan Sync Mapel Ini)</option>
                                        {report.allTenantSubjects.map((m) => (
                                          <option key={m.id} value={m.id}>
                                            {m.nama_mapel}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* ── Footer Aksi ── */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                <span className="text-[11px] text-slate-500">
                  {stats.syncableIds.length > 0
                    ? `${stats.syncableIds.length} rombel siap disinkronkan${
                        stats.remainingUnmappedSubjects > 0
                          ? ` (${stats.remainingUnmappedSubjects} mapel unmapped akan dilewati)`
                          : ''
                      }.`
                    : 'Tidak ada rombel dengan slot akademik siap.'}
                </span>

                <div className="flex items-center gap-2 ml-auto">
                  <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSyncing}>
                    Batal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSyncing || stats.syncableIds.length === 0}
                    onClick={handleConfirm}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    <RefreshCw size={13} className={cn(isSyncing && 'animate-spin')} />
                    <span>
                      {isSyncing
                        ? 'Menyinkronkan...'
                        : `Sinkronkan ${stats.syncableIds.length} Rombel`}
                    </span>
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>
    );
  }
);
