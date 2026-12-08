import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Users,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Search,
  UserPlus,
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

const formatProvisionStatusBadge = (status?: 'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH') => {
  if (status === 'LULUS') {
    return {
      label: 'LULUS (Alumni)',
      className: 'text-indigo-700 border-indigo-300 bg-indigo-50 dark:text-indigo-300 dark:border-indigo-800 dark:bg-indigo-950/40',
    };
  }
  if (status === 'TIDAK_AKTIF') {
    return {
      label: 'TIDAK_AKTIF (Arsip)',
      className: 'text-slate-700 border-slate-300 bg-slate-100 dark:text-slate-300 dark:border-slate-700 dark:bg-slate-800',
    };
  }
  if (status === 'PINDAH') {
    return {
      label: 'PINDAH',
      className: 'text-rose-700 border-rose-300 bg-rose-50 dark:text-rose-300 dark:border-rose-800 dark:bg-rose-950/40',
    };
  }
  return {
    label: 'AKTIF',
    className: 'text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-800 dark:bg-emerald-950/40',
  };
};

export const RaporStagingBulkPreSyncModal: React.FC<RaporStagingBulkPreSyncModalProps> = React.memo(
  function RaporStagingBulkPreSyncModal({
    isOpen,
    onClose,
    report,
    isLoading,
    isSyncing,
    onConfirmBulkSync,
  }) {
    const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
    const [mappingsBySheet, setMappingsBySheet] = useState<Record<string, Record<string, string>>>({});
    const [autoProvision, setAutoProvision] = useState(true);
    const [expandedMapelSheetIds, setExpandedMapelSheetIds] = useState<Set<string>>(new Set());
    const [expandedStudentSheetIds, setExpandedStudentSheetIds] = useState<Set<string>>(new Set());
    const [mapelFilterTab, setMapelFilterTab] = useState<'ATTENTION' | 'ALL'>('ATTENTION');
    const [studentFilterTab, setStudentFilterTab] = useState<'NEW_ONLY' | 'ALL'>('NEW_ONLY');
    const [studentSearch, setStudentSearch] = useState('');

    // Reset langkah saat modal dibuka
    useEffect(() => {
      if (isOpen) {
        setCurrentStep(1);
        setStudentSearch('');
      }
    }, [isOpen]);

    // Inisialisasi state pemetaan mapel & ekspansi baris ketika report siap
    useEffect(() => {
      if (!report) {
        setMappingsBySheet({});
        setExpandedMapelSheetIds(new Set());
        setExpandedStudentSheetIds(new Set());
        return;
      }

      const initialMappings: Record<string, Record<string, string>> = {};
      const autoExpandedMapel = new Set<string>();
      const autoExpandedStudents = new Set<string>();
      let hasMapelIssue = false;
      let hasNewStudents = false;

      for (const sheet of report.sheets) {
        initialMappings[sheet.stagingId] = { ...(sheet.suggestedMapping || {}) };
        if (!sheet.canSync || sheet.subjectSlots.unmatchedCount > 0) {
          autoExpandedMapel.add(sheet.stagingId);
          hasMapelIssue = true;
        }
        if (sheet.studentSummary.unmatchedCount > 0) {
          hasNewStudents = true;
          if (autoExpandedStudents.size < 2) {
            autoExpandedStudents.add(sheet.stagingId);
          }
        }
      }

      setMappingsBySheet(initialMappings);
      setExpandedMapelSheetIds(autoExpandedMapel);
      setExpandedStudentSheetIds(autoExpandedStudents);
      setMapelFilterTab(hasMapelIssue ? 'ATTENTION' : 'ALL');
      setStudentFilterTab(hasNewStudents ? 'NEW_ONLY' : 'ALL');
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

    const toggleExpandMapelSheet = useCallback((stagingId: string) => {
      setExpandedMapelSheetIds((prev) => {
        const next = new Set(prev);
        if (next.has(stagingId)) next.delete(stagingId);
        else next.add(stagingId);
        return next;
      });
    }, []);

    const toggleExpandStudentSheet = useCallback((stagingId: string) => {
      setExpandedStudentSheetIds((prev) => {
        const next = new Set(prev);
        if (next.has(stagingId)) next.delete(stagingId);
        else next.add(stagingId);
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
          totalStudents: 0,
          matchedStudents: 0,
          unmatchedStudents: 0,
          sheetsWithNewStudents: 0,
          totalMatchedSubjects: 0,
          remainingUnmappedSubjects: 0,
          mapelAttentionCount: 0,
          syncableIds: [] as string[],
          provisionStatuses: [] as Array<'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH'>,
        };
      }

      let totalStudents = 0;
      let matchedStudents = 0;
      let unmatchedStudents = 0;
      let sheetsWithNewStudents = 0;
      let totalMatchedSubjects = 0;
      let remainingUnmappedSubjects = 0;
      let mapelAttentionCount = 0;
      const syncableIds: string[] = [];
      const statusSet = new Set<'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH'>();

      for (const sheet of report.sheets) {
        if (sheet.canSync) syncableIds.push(sheet.stagingId);

        totalStudents += sheet.studentSummary.totalInSheet;
        matchedStudents += sheet.studentSummary.matchedCount;
        unmatchedStudents += sheet.studentSummary.unmatchedCount;
        if (sheet.studentSummary.unmatchedCount > 0) {
          sheetsWithNewStudents++;
          if (sheet.provisionTargetStatus) statusSet.add(sheet.provisionTargetStatus);
        }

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
          mapelAttentionCount++;
        }
      }

      return {
        totalStudents,
        matchedStudents,
        unmatchedStudents,
        sheetsWithNewStudents,
        totalMatchedSubjects,
        remainingUnmappedSubjects,
        mapelAttentionCount,
        syncableIds,
        provisionStatuses: Array.from(statusSet),
      };
    }, [report, mappingsBySheet, getSheetSubjects]);

    const visibleMapelSheets = useMemo(() => {
      if (!report) return [];
      if (mapelFilterTab === 'ALL') return report.sheets;

      return report.sheets.filter((sheet) => {
        if (!sheet.canSync) return true;
        const subjects = getSheetSubjects(sheet);
        const currentMap = mappingsBySheet[sheet.stagingId] || {};
        return subjects.some((sub) => !currentMap[sub] || currentMap[sub] === '');
      });
    }, [report, mapelFilterTab, mappingsBySheet, getSheetSubjects]);

    const visibleStudentSheets = useMemo(() => {
      if (!report) return [];
      const q = studentSearch.trim().toLowerCase();
      return report.sheets.filter((sheet) => {
        if (studentFilterTab === 'NEW_ONLY' && sheet.studentSummary.unmatchedCount === 0) {
          return false;
        }
        if (!q) return true;
        if (sheet.namaKelas.toLowerCase().includes(q)) return true;
        return (
          (sheet.studentSummary.unmatched || []).some(
            (st) => st.nama.toLowerCase().includes(q) || (st.nis || '').toLowerCase().includes(q)
          ) ||
          (sheet.studentSummary.matched || []).some(
            (st) => st.nama.toLowerCase().includes(q) || (st.nis || '').toLowerCase().includes(q)
          )
        );
      });
    }, [report, studentFilterTab, studentSearch]);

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

    const provisionStatusSummaryText =
      stats.provisionStatuses.length === 1
        ? formatProvisionStatusBadge(stats.provisionStatuses[0]).label
        : stats.provisionStatuses.length > 1
        ? stats.provisionStatuses.join(' / ')
        : 'Sesuai Konteks TP';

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
                Wizard Pemeriksaan Bulk Sync ({report?.totalSheets || 0} Rombel)
              </span>
              <span className="block text-[11px] font-normal text-slate-500">
                Verifikasi bertahap slot akademik, siswa baru, dan pemetaan mapel sebelum sinkronisasi massal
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
                Memeriksa slot akademik, daftar siswa, &amp; pemetaan mapel seluruh rombel terpilih...
              </p>
            </div>
          ) : !report ? (
            <div className="p-6 text-center text-slate-500">
              Gagal memuat laporan pemeriksaan kesiapan bulk sync.
            </div>
          ) : (
            <>
              {/* ── Stepper Navigation Header (4 Tahap) ── */}
              <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl">
                {[
                  {
                    step: 1 as const,
                    label: '1. Slot Akademik',
                    icon: Calendar,
                    badge: report.blockedSheetsCount > 0 ? `${report.blockedSheetsCount}` : null,
                    badgeTone: 'rose',
                  },
                  {
                    step: 2 as const,
                    label: '2. Matching Siswa',
                    icon: Users,
                    badge: stats.unmatchedStudents > 0 ? `${stats.unmatchedStudents}` : null,
                    badgeTone: 'amber',
                  },
                  {
                    step: 3 as const,
                    label: '3. Matching Mapel',
                    icon: BookOpen,
                    badge: stats.remainingUnmappedSubjects > 0 ? `${stats.remainingUnmappedSubjects}` : null,
                    badgeTone: 'amber',
                  },
                  {
                    step: 4 as const,
                    label: '4. Konfirmasi Sync',
                    icon: ShieldCheck,
                    badge: null,
                    badgeTone: 'indigo',
                  },
                ].map((s) => {
                  const isActive = currentStep === s.step;
                  const isPast = currentStep > s.step;
                  const Icon = s.icon;
                  return (
                    <button
                      key={s.step}
                      type="button"
                      onClick={() => setCurrentStep(s.step)}
                      className={cn(
                        'flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-[11px] font-bold transition-all text-center truncate cursor-pointer',
                        isActive
                          ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs ring-1 ring-slate-200 dark:ring-slate-700'
                          : isPast
                          ? 'text-emerald-700 dark:text-emerald-400 hover:bg-white/60 dark:hover:bg-slate-900/60'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                      )}
                      aria-label={`Langkah ${s.step}: ${s.label}`}
                    >
                      {isPast ? (
                        <CheckCircle2 size={13} className="text-emerald-600 shrink-0" aria-hidden="true" />
                      ) : (
                        <Icon size={13} className="shrink-0" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline truncate">{s.label}</span>
                      <span className="sm:hidden">{s.step}</span>
                      {s.badge && (
                        <span
                          className={cn(
                            'px-1.5 py-0.2 rounded-full text-[9px] font-extrabold shrink-0',
                            s.badgeTone === 'rose'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300'
                          )}
                        >
                          {s.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* ════════════════════════════════════════════════════════════════
                  STEP 1: KESIAPAN SLOT AKADEMIK PER ROMBEL
                 ════════════════════════════════════════════════════════════════ */}
              {currentStep === 1 && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div
                    className={cn(
                      'p-3 rounded-2xl border flex items-start gap-2.5',
                      report.blockedSheetsCount > 0
                        ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                        : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                    )}
                  >
                    {report.blockedSheetsCount > 0 ? (
                      <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1 text-[11px] leading-relaxed">
                      <p className="font-bold">
                        {report.blockedSheetsCount > 0
                          ? `${report.readySheetsCount} dari ${report.totalSheets} Rombel Siap — ${report.blockedSheetsCount} Rombel Terkunci`
                          : `Seluruh ${report.totalSheets} Rombel Memiliki Slot Akademik Lengkap`}
                      </p>
                      <p className="opacity-90">
                        {report.blockedSheetsCount > 0
                          ? 'Rombel dengan Tahun Pelajaran, Semester, atau Kelas yang belum terdaftar di master akan dilewati saat Bulk Sync.'
                          : 'Tahun Pelajaran, Semester, dan Kelas seluruh rombel terpilih cocok dengan data master sekolah.'}
                      </p>
                    </div>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
                    {report.sheets.map((sheet) => (
                      <div
                        key={sheet.stagingId}
                        className={cn(
                          'p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2',
                          sheet.canSync
                            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                            : 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200 dark:border-rose-800/60'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-slate-100">{sheet.namaKelas}</span>
                            <span className="text-[10px] text-slate-500">
                              {sheet.tahunPelajaranNama} · {sheet.semester}
                            </span>
                          </div>
                          {!sheet.canSync && sheet.blockingReasons.length > 0 && (
                            <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                              {sheet.blockingReasons.join(' • ')}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px]',
                              sheet.academicSlots.tahunPelajaran.isReady
                                ? 'text-emerald-700 border-emerald-300 bg-emerald-50/60'
                                : 'text-rose-700 border-rose-300 bg-rose-50'
                            )}
                          >
                            TP {sheet.academicSlots.tahunPelajaran.isReady ? '✓' : '✗'}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px]',
                              sheet.academicSlots.semester.isReady
                                ? 'text-emerald-700 border-emerald-300 bg-emerald-50/60'
                                : 'text-rose-700 border-rose-300 bg-rose-50'
                            )}
                          >
                            Sem {sheet.academicSlots.semester.isReady ? '✓' : '✗'}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px]',
                              sheet.academicSlots.kelas.isReady
                                ? 'text-emerald-700 border-emerald-300 bg-emerald-50/60'
                                : 'text-rose-700 border-rose-300 bg-rose-50'
                            )}
                          >
                            Kelas {sheet.academicSlots.kelas.isReady ? '✓' : '✗'}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════════
                  STEP 2: MATCHING SISWA & AUTO-PROVISION HISTORIS
                 ════════════════════════════════════════════════════════════════ */}
              {currentStep === 2 && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/60 text-center">
                      <span className="text-[10px] text-slate-500 block">Total Siswa Sheet</span>
                      <span className="text-base font-black text-slate-900 dark:text-slate-100">
                        {stats.totalStudents}
                      </span>
                    </div>
                    <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 text-center">
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block font-medium">
                        Terdaftar di Master
                      </span>
                      <span className="text-base font-black text-emerald-600 dark:text-emerald-300">
                        {stats.matchedStudents}
                      </span>
                    </div>
                    <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200/80 dark:border-amber-800/60 text-center">
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 block font-medium">
                        Siswa Baru (Belum di Master)
                      </span>
                      <span className="text-base font-black text-amber-600 dark:text-amber-300">
                        {stats.unmatchedStudents}
                      </span>
                    </div>
                  </div>

                  {stats.unmatchedStudents > 0 ? (
                    <label className="flex items-start gap-2.5 p-3 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl cursor-pointer hover:bg-amber-100/50 transition-colors">
                      <input
                        type="checkbox"
                        checked={autoProvision}
                        onChange={(e) => setAutoProvision(e.target.checked)}
                        className="rounded border-amber-400 text-indigo-600 focus:ring-indigo-500 w-4 h-4 mt-0.5 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-amber-950 dark:text-amber-200 block text-xs">
                          Daftarkan {stats.unmatchedStudents} Siswa Baru Otomatis ({provisionStatusSummaryText})
                        </span>
                        <span className="text-[11px] text-amber-800 dark:text-amber-300 block leading-relaxed mt-0.5">
                          {stats.provisionStatuses.length === 1 && stats.provisionStatuses[0] === 'LULUS'
                            ? 'Siswa TP lampau yang sudah lulus otomatis dibuat berstatus LULUS (Alumni, tidak masuk siswa aktif) beserta akun login (username NIS/NISN, password awal NISN/NIS) agar alumni tetap bisa login & melihat riwayat rapor/tracer study.'
                            : stats.provisionStatuses.length === 1 && stats.provisionStatuses[0] === 'TIDAK_AKTIF'
                            ? 'Siswa TP lampau yang belum ada di master aktif otomatis dibuat berstatus TIDAK_AKTIF (arsip historis, tidak masuk siswa aktif) beserta akun login (username NIS/NISN, password awal NISN/NIS).'
                            : 'Siswa yang belum ditemukan di master akan dibuat otomatis sesuai konteks tahun pelajaran masing-masing rombel (AKTIF / LULUS / TIDAK_AKTIF) beserta akun login (username NIS/NISN, password awal NISN/NIS).'}
                        </span>
                      </div>
                    </label>
                  ) : (
                    <div className="p-3 rounded-2xl border bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
                      <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                      <p className="text-[11px] font-medium">
                        Seluruh {stats.totalStudents} siswa di {report.totalSheets} rombel sudah terdaftar di Master Siswa.
                      </p>
                    </div>
                  )}

                  {/* Filter & Pencarian Siswa */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl gap-1">
                      <button
                        type="button"
                        onClick={() => setStudentFilterTab('NEW_ONLY')}
                        className={cn(
                          'px-3 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                          studentFilterTab === 'NEW_ONLY'
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        )}
                      >
                        Ada Siswa Baru ({stats.sheetsWithNewStudents})
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentFilterTab('ALL')}
                        className={cn(
                          'px-3 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                          studentFilterTab === 'ALL'
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        )}
                      >
                        Semua Rombel ({report.totalSheets})
                      </button>
                    </div>

                    <div className="relative flex-1 min-w-[180px] max-w-xs">
                      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Cari kelas, nama, atau NIS..."
                        className="w-full h-8 pl-8 pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="max-h-[250px] overflow-y-auto space-y-2 pr-1">
                    {visibleStudentSheets.length === 0 ? (
                      <div className="p-5 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 text-[11px]">
                        Tidak ada rombel yang sesuai filter.
                      </div>
                    ) : (
                      visibleStudentSheets.map((sheet) => {
                        const isExpanded = expandedStudentSheetIds.has(sheet.stagingId);
                        const matched = sheet.studentSummary.matched || [];
                        const unmatched = sheet.studentSummary.unmatched || [];
                        const statusInfo = formatProvisionStatusBadge(sheet.provisionTargetStatus);

                        return (
                          <div
                            key={sheet.stagingId}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => toggleExpandStudentSheet(sheet.stagingId)}
                              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isExpanded ? (
                                  <ChevronDown size={14} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={14} className="text-slate-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-900 dark:text-slate-100 mr-2">
                                    {sheet.namaKelas}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    {sheet.tahunPelajaranNama} · {sheet.semester}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                  {sheet.studentSummary.matchedCount}/{sheet.studentSummary.totalInSheet} cocok
                                </span>
                                {sheet.studentSummary.unmatchedCount > 0 && (
                                  <>
                                    <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50">
                                      <UserPlus size={10} className="mr-1" />+{sheet.studentSummary.unmatchedCount} Baru
                                    </Badge>
                                    {autoProvision && (
                                      <Badge variant="outline" className={cn('text-[10px]', statusInfo.className)}>
                                        {statusInfo.label}
                                      </Badge>
                                    )}
                                  </>
                                )}
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="px-3.5 pb-3 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60 space-y-2.5">
                                {matched.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                      Terdaftar di Master ({matched.length})
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                                      {matched?.map((st, idx) => (
                                        <div
                                          key={`${sheet.stagingId}-matched-${st.nis || st.nama}-${idx}`}
                                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/50 flex items-center justify-between gap-2"
                                        >
                                          <div className="min-w-0">
                                            <span className="font-semibold text-emerald-950 dark:text-emerald-200 truncate block">
                                              {st.nama}
                                            </span>
                                            <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400 block truncate">
                                              NIS: {st.nis || st.masterNis || '-'}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <span className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-900 text-[9px] font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">
                                              {st.matchedBy || 'NIS'}
                                            </span>
                                            {st.masterStatus && (
                                              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-600 dark:text-slate-300">
                                                {st.masterStatus}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {unmatched.length === 0 ? (
                                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                    Semua siswa di rombel ini sudah terdaftar di Master Siswa.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {matched.length > 0 && (
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                        Siswa Baru ({unmatched.length})
                                      </div>
                                    )}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                                      {unmatched?.map((st, idx) => (
                                        <div
                                          key={`${sheet.stagingId}-${st.nis || st.nama}-${idx}`}
                                          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2"
                                        >
                                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                            {st.nama}
                                          </span>
                                          <span className="text-[10px] text-slate-400 shrink-0">
                                            NIS: {st.nis || 'AUTO'}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════════
                  STEP 3: MATCHING MATA PELAJARAN PER ROMBEL
                 ════════════════════════════════════════════════════════════════ */}
              {currentStep === 3 && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  {stats.remainingUnmappedSubjects === 0 ? (
                    <div className="p-3 rounded-2xl border bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                        <p className="text-[11px] font-bold">
                          Seluruh Mata Pelajaran Berhasil Dipadankan!
                        </p>
                      </div>
                      <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0">
                        {stats.totalMatchedSubjects} Terpetakan
                      </span>
                    </div>
                  ) : (
                    <div className="p-3 rounded-2xl border bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                      <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                      <p className="text-[11px] leading-relaxed">
                        <strong>{stats.remainingUnmappedSubjects} kolom mata pelajaran</strong> belum dipetakan. Pilih
                        mapel tujuan di bawah atau pilih <em>Abaikan</em> agar nilainya tidak terlewat.
                      </p>
                    </div>
                  )}

                  <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => setMapelFilterTab('ATTENTION')}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                        mapelFilterTab === 'ATTENTION'
                          ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      )}
                    >
                      Perlu Perhatian ({stats.mapelAttentionCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapelFilterTab('ALL')}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                        mapelFilterTab === 'ALL'
                          ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      )}
                    >
                      Semua Rombel ({report.totalSheets})
                    </button>
                  </div>

                  <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1">
                    {visibleMapelSheets.length === 0 ? (
                      <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 text-[11px]">
                        Tidak ada rombel yang memerlukan koreksi mapel. Klik tab Semua Rombel jika ingin meninjau hasil
                        auto-match.
                      </div>
                    ) : (
                      visibleMapelSheets.map((sheet) => {
                        const isExpanded = expandedMapelSheetIds.has(sheet.stagingId);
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
                              onClick={() => toggleExpandMapelSheet(sheet.stagingId)}
                              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isExpanded ? (
                                  <ChevronDown size={14} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={14} className="text-slate-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-900 dark:text-slate-100 mr-2">
                                    {sheet.namaKelas}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    {sheet.tahunPelajaranNama} · {sheet.semester}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {!sheet.canSync ? (
                                  <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-300">
                                    <XCircle size={11} className="mr-1" /> Slot Belum Siap
                                  </Badge>
                                ) : unmappedList.length > 0 ? (
                                  <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50">
                                    <AlertTriangle size={11} className="mr-1" /> {unmappedList.length} Unmapped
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
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════════
                  STEP 4: KONFIRMASI & EKSEKUSI BULK SYNC
                 ════════════════════════════════════════════════════════════════ */}
              {currentStep === 4 && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                      <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11px]">
                        <Calendar size={14} className="text-indigo-600" />
                        Rombel Siap Sync
                      </span>
                      <div className="text-[11px] space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Akan Disinkronkan:</span>
                          <span className="font-bold text-emerald-600">{stats.syncableIds.length} Rombel</span>
                        </div>
                        {report.blockedSheetsCount > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Dilewati (Blocked):</span>
                            <span className="font-bold text-rose-600">{report.blockedSheetsCount} Rombel</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                      <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11px]">
                        <Users size={14} className="text-indigo-600" />
                        Kesiapan Siswa
                      </span>
                      <div className="text-[11px] space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Sudah di Master:</span>
                          <span className="font-bold text-emerald-600">{stats.matchedStudents} Siswa</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Siswa Baru:</span>
                          <span className="font-bold text-amber-600">
                            {stats.unmatchedStudents}{' '}
                            {stats.unmatchedStudents === 0
                              ? ''
                              : autoProvision
                              ? `(${provisionStatusSummaryText})`
                              : '(Dilewati)'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                      <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11px]">
                        <BookOpen size={14} className="text-indigo-600" />
                        Pemetaan Mapel
                      </span>
                      <div className="text-[11px] space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Terpetakan:</span>
                          <span className="font-bold text-emerald-600">{stats.totalMatchedSubjects} Kolom</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Unmapped:</span>
                          <span
                            className={cn(
                              'font-bold',
                              stats.remainingUnmappedSubjects > 0 ? 'text-amber-600' : 'text-emerald-600'
                            )}
                          >
                            {stats.remainingUnmappedSubjects} Kolom
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {stats.remainingUnmappedSubjects > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-[11px] flex items-center gap-2">
                      <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                      <span>
                        Masih ada <strong>{stats.remainingUnmappedSubjects} mapel</strong> belum dipetakan dan akan
                        dilewati jika Anda melanjutkan.
                      </span>
                    </div>
                  )}

                  <div className="max-h-[220px] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {report.sheets.map((sheet) => {
                      const subjects = getSheetSubjects(sheet);
                      const currentMap = mappingsBySheet[sheet.stagingId] || {};
                      const mappedCnt = subjects.filter((s) => currentMap[s] && currentMap[s] !== '').length;
                      const statusInfo = formatProvisionStatusBadge(sheet.provisionTargetStatus);

                      return (
                        <div
                          key={sheet.stagingId}
                          className="px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 dark:text-slate-100 mr-1.5">
                              {sheet.namaKelas}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {sheet.tahunPelajaranNama} · {sheet.semester}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                            {!sheet.canSync ? (
                              <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-300">
                                Dilewati
                              </Badge>
                            ) : (
                              <>
                                {sheet.studentSummary.unmatchedCount > 0 && (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'text-[10px]',
                                      autoProvision ? statusInfo.className : 'text-slate-500 border-slate-300'
                                    )}
                                  >
                                    +{sheet.studentSummary.unmatchedCount} {autoProvision ? statusInfo.label : 'dilewati'}
                                  </Badge>
                                )}
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'text-[10px]',
                                    mappedCnt === subjects.length
                                      ? 'text-emerald-700 border-emerald-300 bg-emerald-50'
                                      : 'text-amber-700 border-amber-300 bg-amber-50'
                                  )}
                                >
                                  {mappedCnt}/{subjects.length} Mapel
                                </Badge>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── Footer Navigasi Wizard ── */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  {currentStep === 1 ? (
                    <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSyncing}>
                      Batal
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSyncing}
                      onClick={() => setCurrentStep((prev) => Math.max(1, prev - 1) as 1 | 2 | 3 | 4)}
                      className="gap-1.5"
                    >
                      <ArrowLeft size={13} />
                      <span>Kembali</span>
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  {currentStep < 4 ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setCurrentStep((prev) => Math.min(4, prev + 1) as 1 | 2 | 3 | 4)}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                    >
                      <span>
                        {currentStep === 1
                          ? 'Lanjut: Matching Siswa'
                          : currentStep === 2
                          ? 'Lanjut: Matching Mapel'
                          : 'Lanjut: Konfirmasi Sync'}
                      </span>
                      <ArrowRight size={13} />
                    </Button>
                  ) : (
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
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>
    );
  }
);
