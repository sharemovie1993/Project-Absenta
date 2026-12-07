import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Printer,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../ui/Button';

export interface DokumenRaporActionControlsProps {
  totalStudents: number;
  isLoading?: boolean;
  hasLegerData?: boolean;
  isJenjangSmk: boolean;
  modeCetakRapor?: 'CP_ONLY' | 'SUMATIF_AND_CP' | 'SUMATIF_ONLY';
  isBatchPrinting?: boolean;
  isBatchPklPrinting?: boolean;
  isBatchSertifikatPrinting?: boolean;
  showLogoKananSertifikat?: boolean;
  toggleShowLogoKananSertifikat?: () => void;
  onPrintLeger: () => void;
  onExportLeger: () => void;
  onBatchPrintBiodata?: () => void;
  onBatchPrintRapor?: () => void;
  onBatchPrintRaporSumatif?: () => void;
  onBatchPrintP5?: () => void;
  onBatchPrintRaporPkl?: () => void;
  onBatchPrintSertifikatPkl?: () => void;
  onBatchPrintBundelLengkap?: () => void;
  onOpenCertSettings?: () => void;
  onOpenUkkBatch?: () => void;
}

/**
 * Kontrol aksi kelas terpadu pada tab Dokumen Rapor:
 * - Dropdown "Cetak Leger" (Buku Leger PDF resmi & Ekspor Excel .xlsx)
 * - Dropdown "Cetak Sekaligus" (Batch PDF Biodata, Rapor Semester, Sumatif, P5, PKL, UKK, & Bundel Lengkap)
 */
export const DokumenRaporActionControls: React.FC<DokumenRaporActionControlsProps> = React.memo(({
  totalStudents,
  isLoading = false,
  hasLegerData = true,
  isJenjangSmk,
  modeCetakRapor = 'CP_ONLY',
  isBatchPrinting = false,
  isBatchPklPrinting = false,
  isBatchSertifikatPrinting = false,
  showLogoKananSertifikat = false,
  toggleShowLogoKananSertifikat,
  onPrintLeger,
  onExportLeger,
  onBatchPrintBiodata,
  onBatchPrintRapor,
  onBatchPrintRaporSumatif,
  onBatchPrintP5,
  onBatchPrintRaporPkl,
  onBatchPrintSertifikatPkl,
  onBatchPrintBundelLengkap,
  onOpenCertSettings,
  onOpenUkkBatch,
}) => {
  const [isLegerMenuOpen, setIsLegerMenuOpen] = useState(false);
  const [isCetakSekaligusOpen, setIsCetakSekaligusOpen] = useState(false);

  const legerMenuRef = useRef<HTMLDivElement>(null);
  const cetakSekaligusRef = useRef<HTMLDivElement>(null);

  const actionsDisabled = !hasLegerData || isLoading || totalStudents === 0;
  const showSumatif = modeCetakRapor === 'SUMATIF_AND_CP' || modeCetakRapor === 'SUMATIF_ONLY';

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (legerMenuRef.current && !legerMenuRef.current.contains(target)) {
        setIsLegerMenuOpen(false);
      }
      if (cetakSekaligusRef.current && !cetakSekaligusRef.current.contains(target)) {
        setIsCetakSekaligusOpen(false);
      }
    };

    if (isLegerMenuOpen || isCetakSekaligusOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isLegerMenuOpen, isCetakSekaligusOpen]);

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* 1. Dropdown Cetak Leger (PDF & Excel) */}
      <div className="relative inline-block text-left" ref={legerMenuRef}>
        <Button
          type="button"
          variant="outline"
          disabled={actionsDisabled}
          onClick={() => {
            setIsLegerMenuOpen((prev) => !prev);
            setIsCetakSekaligusOpen(false);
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

      {/* 2. Dropdown Cetak Sekaligus (Batch PDF) */}
      <div className="relative inline-block text-left" ref={cetakSekaligusRef}>
        <Button
          type="button"
          disabled={isBatchPrinting || actionsDisabled}
          onClick={() => {
            setIsCetakSekaligusOpen((prev) => !prev);
            setIsLegerMenuOpen(false);
          }}
          className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-xs transition-all h-9 px-3.5 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer text-xs"
          title="Pilihan cetak dokumen rapor sekelas dalam 1 file PDF gabungan"
        >
          {isBatchPrinting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Printer className="w-3.5 h-3.5" />
          )}
          <span>Cetak Sekaligus</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              isCetakSekaligusOpen ? 'rotate-180' : ''
            }`}
          />
        </Button>

        {isCetakSekaligusOpen && (
          <div className="absolute right-0 mt-2 w-72 sm:w-80 origin-top-right rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 py-1.5 divide-y divide-slate-100 dark:divide-slate-800 animate-in fade-in zoom-in-95 duration-100">
            <div className="px-3 py-1.5">
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                PILIHAN CETAK MASSAL ({totalStudents} SISWA)
              </p>
            </div>

            <div className="p-1 space-y-0.5">
              {onBatchPrintBiodata && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onBatchPrintBiodata();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <UserCheck size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                      Biodata &amp; Sampul Rapor
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Cover &amp; 17 Butir Data Diri (2 Hal/Siswa)
                    </div>
                  </div>
                </button>
              )}

              {onBatchPrintRapor && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onBatchPrintRapor();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <FileText size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-300">
                      Rapor Semester (CK1 &amp; CK2)
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Intrakurikuler, Ekskul, Presensi &amp; Catatan
                    </div>
                  </div>
                </button>
              )}

              {showSumatif && onBatchPrintRaporSumatif && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onBatchPrintRaporSumatif();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Award size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300">
                      Rapor Penilaian Sumatif
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Daftar Nilai Sumatif Lingkup Materi
                    </div>
                  </div>
                </button>
              )}

              {onBatchPrintP5 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onBatchPrintP5();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Sparkles size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-purple-700 dark:group-hover:text-purple-300">
                      Rapor Projek (P5)
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Kokurikuler Profil Pelajar Pancasila
                    </div>
                  </div>
                </button>
              )}

              {isJenjangSmk && onBatchPrintRaporPkl && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onBatchPrintRaporPkl();
                  }}
                  disabled={isBatchPklPrinting}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group disabled:opacity-50"
                >
                  <div className="w-7 h-7 rounded-lg bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    {isBatchPklPrinting ? <Loader2 size={14} className="animate-spin" /> : <Building2 size={14} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300">
                      Rapor PKL
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Kompilasi Penilaian DUDI Sekelas
                    </div>
                  </div>
                </button>
              )}

              {isJenjangSmk && onBatchPrintSertifikatPkl && (
                <div className="flex items-center gap-1 group">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCetakSekaligusOpen(false);
                      onBatchPrintSertifikatPkl();
                    }}
                    disabled={isBatchSertifikatPrinting}
                    className="flex-1 min-w-0 text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      {isBatchSertifikatPrinting ? <Loader2 size={14} className="animate-spin" /> : <Award size={14} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 truncate">
                        Sertifikat PKL
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        Piagam &amp; Nilai DUDI Sekelas
                      </div>
                    </div>
                  </button>

                  {onOpenCertSettings && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsCetakSekaligusOpen(false);
                        onOpenCertSettings();
                      }}
                      title="Buka Pengaturan Cetak Sertifikat PKL (Logo, PIC, DUDI, dll)"
                      className="px-2 py-1 text-[10px] font-bold rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <SlidersHorizontal className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      <span>Atur</span>
                    </button>
                  )}

                  {toggleShowLogoKananSertifikat && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleShowLogoKananSertifikat();
                      }}
                      title="Aktifkan/nonaktifkan Logo Kanan Kop Surat Sertifikat PKL"
                      className={`px-2 py-1 mr-1 text-[10px] font-bold rounded-md border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        showLogoKananSertifikat
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      Logo: {showLogoKananSertifikat ? 'ON' : 'OFF'}
                    </button>
                  )}
                </div>
              )}

              {isJenjangSmk && onOpenUkkBatch && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onOpenUkkBatch();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-orange-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-orange-100 dark:bg-orange-900/50 text-orange-700 dark:text-orange-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Award size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-orange-700 dark:group-hover:text-orange-300">
                      Sertifikat UKK Sekelas
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Pratinjau &amp; Cetak Massal
                    </div>
                  </div>
                </button>
              )}
            </div>

            {onBatchPrintBundelLengkap && (
              <div className="p-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsCetakSekaligusOpen(false);
                    onBatchPrintBundelLengkap();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Layers size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                      Bundel Rapor Lengkap Sekelas
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Cover + Biodata + Nilai CK1-CK2 Terpadu
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

DokumenRaporActionControls.displayName = 'DokumenRaporActionControls';
