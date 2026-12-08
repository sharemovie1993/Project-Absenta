import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarRange,
  ChevronDown,
  FileSpreadsheet,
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

/**
 * Kontrol aksi kelas terpadu pada tab Dokumen Rapor:
 * - Dropdown "Cetak Leger" (Buku Leger PDF resmi & Ekspor Excel .xlsx) dengan pemilih Periode Lintas TP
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
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('');

  const legerMenuRef = useRef<HTMLDivElement>(null);

  const actionsDisabled = !hasLegerData || isLoading || totalStudents === 0;

  useEffect(() => {
    if (!legerPeriodOptions.length) {
      setSelectedPeriodKey('');
      return;
    }
    const stillValid = selectedPeriodKey && legerPeriodOptions.some((o) => o.key === selectedPeriodKey);
    if (!stillValid) {
      const currentOpt = legerPeriodOptions.find((o) => o.isCurrent) || legerPeriodOptions[0];
      setSelectedPeriodKey(currentOpt.key);
    }
  }, [legerPeriodOptions, selectedPeriodKey]);

  const selectedPeriod = useMemo(
    () => legerPeriodOptions.find((o) => o.key === selectedPeriodKey) || legerPeriodOptions[0],
    [legerPeriodOptions, selectedPeriodKey]
  );

  const cohortOptions = useMemo(
    () => legerPeriodOptions.filter((o) => o.source === 'COHORT'),
    [legerPeriodOptions]
  );
  const archiveOptions = useMemo(
    () => legerPeriodOptions.filter((o) => o.source === 'CLASS_ARCHIVE'),
    [legerPeriodOptions]
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (legerMenuRef.current && !legerMenuRef.current.contains(target)) {
        setIsLegerMenuOpen(false);
      }
    };

    if (isLegerMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isLegerMenuOpen]);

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
          <div className="absolute right-0 mt-2 w-76 origin-top-right rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-100">
            {legerPeriodOptions.length > 1 && (
              <div className="px-2 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 space-y-1.5 mb-1">
                <label
                  htmlFor="leger-period-select"
                  className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  <CalendarRange size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Periode Leger (Lintas TP)</span>
                </label>
                <select
                  id="leger-period-select"
                  value={selectedPeriod?.key || ''}
                  onChange={(e) => setSelectedPeriodKey(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 cursor-pointer"
                >
                  {cohortOptions.length > 0 && (
                    <optgroup label="Riwayat Rombel Ini (Lintas TP)">
                      {cohortOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.semesterNumber ? `Smt ${opt.semesterNumber} (${opt.semesterLabel})` : opt.semesterNama} · {opt.tahunPelajaranTahun} · {opt.kelasNama}
                          {opt.isCurrent ? ' (Aktif)' : opt.siswaDinilaiCount > 0 ? ` (${opt.siswaDinilaiCount} siswa)` : ' (Kosong)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {archiveOptions.length > 0 && (
                    <optgroup label="Arsip Kelas Ini (TP Sebelumnya)">
                      {archiveOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.semesterLabel} · {opt.tahunPelajaranTahun} · {opt.kelasNama} ({opt.siswaDinilaiCount} siswa)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {selectedPeriod && !selectedPeriod.isCurrent && (
                  <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 rounded-md px-2 py-1 truncate">
                    Arsip: {selectedPeriod.kelasNama} • TP {selectedPeriod.tahunPelajaranTahun} • {selectedPeriod.semesterLabel}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setIsLegerMenuOpen(false);
                onPrintLeger(selectedPeriod);
              }}
              className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
            >
              <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <BookOpen size={14} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300">
                  Cetak Buku Leger (PDF)
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {selectedPeriod && !selectedPeriod.isCurrent
                    ? `${selectedPeriod.kelasNama} · TP ${selectedPeriod.tahunPelajaranTahun} (${selectedPeriod.semesterLabel})`
                    : 'Format resmi PDF sekelas'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsLegerMenuOpen(false);
                onExportLeger(selectedPeriod);
              }}
              className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
            >
              <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <FileSpreadsheet size={14} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                  Ekspor Excel Leger
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {selectedPeriod && !selectedPeriod.isCurrent
                    ? `${selectedPeriod.kelasNama} · TP ${selectedPeriod.tahunPelajaranTahun} (.xlsx)`
                    : 'File spreadsheet (.xlsx)'}
                </div>
              </div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
});

DokumenRaporActionControls.displayName = 'DokumenRaporActionControls';
