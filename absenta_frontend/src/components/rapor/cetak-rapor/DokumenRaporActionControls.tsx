import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  FileSpreadsheet,
} from 'lucide-react';
import { Button } from '../../ui/Button';

export interface DokumenRaporActionControlsProps {
  totalStudents: number;
  isLoading?: boolean;
  hasLegerData?: boolean;
  onPrintLeger: () => void;
  onExportLeger: () => void;
}

/**
 * Kontrol aksi kelas terpadu pada tab Dokumen Rapor:
 * - Dropdown "Cetak Leger" (Buku Leger PDF resmi & Ekspor Excel .xlsx)
 */
export const DokumenRaporActionControls: React.FC<DokumenRaporActionControlsProps> = React.memo(({
  totalStudents,
  isLoading = false,
  hasLegerData = true,
  onPrintLeger,
  onExportLeger,
}) => {
  const [isLegerMenuOpen, setIsLegerMenuOpen] = useState(false);

  const legerMenuRef = useRef<HTMLDivElement>(null);

  const actionsDisabled = !hasLegerData || isLoading || totalStudents === 0;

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
          <div className="absolute right-0 mt-2 w-60 origin-top-right rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
            <button
              type="button"
              onClick={() => {
                setIsLegerMenuOpen(false);
                onPrintLeger();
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
                  Format resmi PDF sekelas
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsLegerMenuOpen(false);
                onExportLeger();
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
                  File spreadsheet (.xlsx)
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
