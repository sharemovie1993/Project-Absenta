import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  FileSpreadsheet,
  History,
} from 'lucide-react';
import { Button } from '../../ui/Button';
import type { LegerPeriodOption } from '@/types/cetakRapor.types';

export interface DokumenRaporActionControlsProps {
  totalStudents: number;
  isLoading?: boolean;
  hasLegerData?: boolean;
  legerPeriodOptions?: LegerPeriodOption[];
  onPrintLeger: (target?: LegerPeriodOption) => void;
  onExportLeger: (target?: LegerPeriodOption) => void;
}

type LegerActionKey = 'pdf' | 'excel';

const formatPeriodLabel = (opt: LegerPeriodOption): string =>
  `${opt.semesterNumber ? `Smt ${opt.semesterNumber} (${opt.semesterLabel})` : opt.semesterLabel} · ${opt.tahunPelajaranTahun}`;

/**
 * Kontrol aksi kelas terpadu pada tab Dokumen Rapor:
 * - Dropdown "Cetak Leger" mengikuti konteks yang sedang dipilih (TP & semester aktif di filter).
 * - Hover pada item Cetak Buku Leger (PDF) / Ekspor Excel memunculkan submenu pilihan periode:
 *   konteks sekarang atau TP lampau (riwayat angkatan & arsip rombel).
 */
export const DokumenRaporActionControls: React.FC<DokumenRaporActionControlsProps> = React.memo(({
  totalStudents,
  isLoading = false,
  hasLegerData = true,
  legerPeriodOptions = [],
  onPrintLeger,
  onExportLeger,
}) => {
  const [isLegerMenuOpen, setIsLegerMenuOpen] = useState(false);
  const [hoveredAction, setHoveredAction] = useState<LegerActionKey | null>(null);

  const legerMenuRef = useRef<HTMLDivElement>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const actionsDisabled = !hasLegerData || isLoading || totalStudents === 0;

  const currentPeriod = useMemo(
    () => legerPeriodOptions.find((o) => o.isCurrent) || undefined,
    [legerPeriodOptions]
  );

  // Periode lampau: urut dari yang terbaru ke terlama
  const pastPeriods = useMemo(
    () =>
      legerPeriodOptions
        .filter((o) => !o.isCurrent)
        .slice()
        .reverse(),
    [legerPeriodOptions]
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (legerMenuRef.current && !legerMenuRef.current.contains(target)) {
        setIsLegerMenuOpen(false);
        setHoveredAction(null);
      }
    };

    if (isLegerMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isLegerMenuOpen]);

  useEffect(
    () => () => {
      if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    },
    []
  );

  const openFlyout = (key: LegerActionKey) => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setHoveredAction(key);
  };

  const scheduleCloseFlyout = (key: LegerActionKey) => {
    if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    hoverCloseTimerRef.current = setTimeout(() => {
      setHoveredAction((prev) => (prev === key ? null : prev));
    }, 120);
  };

  const runAction = (key: LegerActionKey, target?: LegerPeriodOption) => {
    setIsLegerMenuOpen(false);
    setHoveredAction(null);
    if (key === 'pdf') onPrintLeger(target);
    else onExportLeger(target);
  };

  const hasPast = pastPeriods.length > 0;

  const renderActionItem = (key: LegerActionKey) => {
    const isPdf = key === 'pdf';
    const Icon = isPdf ? BookOpen : FileSpreadsheet;
    const title = isPdf ? 'Cetak Buku Leger (PDF)' : 'Ekspor Excel Leger';
    const subtitle = isPdf ? 'Format resmi PDF sekelas' : 'File spreadsheet (.xlsx)';
    const hoverBg = isPdf
      ? 'hover:bg-amber-50 dark:hover:bg-amber-950/40'
      : 'hover:bg-emerald-50 dark:hover:bg-emerald-950/40';
    const iconBg = isPdf
      ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300'
      : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300';
    const titleHover = isPdf
      ? 'group-hover:text-amber-700 dark:group-hover:text-amber-300'
      : 'group-hover:text-emerald-700 dark:group-hover:text-emerald-300';
    const isFlyoutOpen = hoveredAction === key && hasPast;

    return (
      <div
        className="relative"
        onMouseEnter={() => openFlyout(key)}
        onMouseLeave={() => scheduleCloseFlyout(key)}
        onFocus={() => openFlyout(key)}
      >
        <button
          type="button"
          onClick={() => runAction(key, currentPeriod)}
          className={`w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 ${hoverBg} rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group`}
        >
          <div
            className={`w-7 h-7 rounded-lg ${iconBg} flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform`}
          >
            <Icon size={14} />
          </div>
          <div className="min-w-0 flex-1">
            <div className={`font-bold text-slate-800 dark:text-slate-100 ${titleHover}`}>{title}</div>
            <div className="text-[10px] text-slate-400 truncate">
              {currentPeriod ? `${currentPeriod.kelasNama} · ${formatPeriodLabel(currentPeriod)}` : subtitle}
            </div>
          </div>
          {hasPast && <ChevronLeft size={14} className="text-slate-400 shrink-0" aria-hidden="true" />}
        </button>

        {isFlyoutOpen && (
          <div
            // pr-1.5 menjembatani celah agar hover tidak terputus saat kursor pindah ke submenu
            className="absolute right-full top-0 pr-1.5 z-50"
            onMouseEnter={() => openFlyout(key)}
            onMouseLeave={() => scheduleCloseFlyout(key)}
          >
            <div className="w-72 max-h-80 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 space-y-0.5 animate-in fade-in slide-in-from-right-1 duration-100">
              {currentPeriod && (
                <>
                  <div className="px-2 pt-1 pb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <CalendarRange size={11} className="text-amber-600 dark:text-amber-400" />
                    <span>Konteks Sekarang</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAction(key, currentPeriod)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-800 dark:text-slate-100 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
                  >
                    <div className="truncate">
                      {formatPeriodLabel(currentPeriod)}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {currentPeriod.kelasNama} (Aktif)
                    </div>
                  </button>
                </>
              )}

              <div className="px-2 pt-1.5 pb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <History size={11} className="text-indigo-500" />
                <span>Tahun Pelajaran Lampau</span>
              </div>
              {pastPeriods.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => runAction(key, opt)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{formatPeriodLabel(opt)}</span>
                    {opt.source === 'CLASS_ARCHIVE' && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-500">
                        Arsip
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {opt.kelasNama}
                    {opt.siswaDinilaiCount > 0 ? ` · ${opt.siswaDinilaiCount} siswa` : ' · belum ada nilai'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* Dropdown Cetak Leger (PDF & Excel) */}
      <div className="relative inline-block text-left" ref={legerMenuRef}>
        <Button
          type="button"
          variant="outline"
          disabled={actionsDisabled}
          onClick={() => {
            setIsLegerMenuOpen((prev) => !prev);
            setHoveredAction(null);
          }}
          className="border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-xl font-bold text-xs h-9 px-3 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          title="Cetak Buku Leger PDF resmi atau ekspor Excel leger nilai sekelas"
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Cetak Leger</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-amber-600 dark:text-amber-400 transition-transform ${
              isLegerMenuOpen ? 'rotate-180' : ''
            }`}
          />
        </Button>

        {isLegerMenuOpen && (
          <div className="absolute right-0 mt-2 w-64 origin-top-right rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
            {renderActionItem('pdf')}
            {renderActionItem('excel')}
            {hasPast && (
              <div className="px-3 py-1.5 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800 mt-0.5">
                Arahkan kursor ke menu untuk memilih tahun pelajaran lampau.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

DokumenRaporActionControls.displayName = 'DokumenRaporActionControls';
