import React, { useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, FileText, Layers } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
} from '@/components/ui/PrintHeader';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import type { WordEditorPage } from '@/components/common/WordEditorModal';

export interface KospPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle?: string;
  tahunPelajaranNama?: string;
  schoolName?: string;
  pages: WordEditorPage[];
  initialChapterIndex?: number | 'ALL';
}

interface FlattenedKospSheet {
  chapterIndex: number;
  chapterLabel: string;
  subIndex: number;
  isCover: boolean;
  html: string;
}

const PAGEBREAK_REGEX =
  /(?:<p[^>]*>.*?<!--\s*pagebreak\s*-->.*?<\/p>|<img[^>]*class="[^"]*mce-pagebreak[^"]*"[^>]*\/?>|<div[^>]*class="[^"]*mce-pagebreak[^"]*"[^>]*>.*?<\/div>|<!--\s*pagebreak\s*-->)/gi;

const LEGACY_KOP_DIV_REGEX = /<div[^>]*id=["']kop-surat-shared["'][^>]*>[\s\S]*?<\/div>\s*/gi;

function sanitizeKospSheetHtml(rawHtml: string, stripLegacyKop: boolean): string {
  let cleaned = (rawHtml || '').trim();
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(cleaned, 'text/html');
    let blocks = doc.querySelectorAll('.kosp-document-page-block');
    let guard = 0;
    while (blocks.length > 0 && guard < 20) {
      blocks.forEach((el) => {
        const parent = el.parentNode;
        if (!parent) return;
        while (el.firstChild) {
          parent.insertBefore(el.firstChild, el);
        }
        parent.removeChild(el);
      });
      blocks = doc.querySelectorAll('.kosp-document-page-block');
      guard++;
    }
    if (stripLegacyKop) {
      doc.querySelectorAll('#kop-surat-shared').forEach((el) => el.remove());
    }
    cleaned = doc.body.innerHTML.trim();
  } else {
    cleaned = cleaned
      .replace(/<div[^>]*class="[^"]*kosp-document-page-block[^"]*"[^>]*>/gi, '')
      .trim();
    if (stripLegacyKop) {
      cleaned = cleaned.replace(LEGACY_KOP_DIV_REGEX, '').trim();
    }
  }
  return cleaned;
}

export const KospPrintModal: React.FC<KospPrintModalProps> = React.memo(
  ({
    isOpen,
    onClose,
    documentTitle = 'Dokumen KOSP',
    tahunPelajaranNama = '',
    schoolName = '',
    pages,
    initialChapterIndex = 'ALL',
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [showKop, setShowKop] = useState(true);
    const [skipKopOnCover, setSkipKopOnCover] = useState(true);
    const [showLogoDaerah, setShowLogoDaerah] = useState(true);
    const [showLogoSekolah, setShowLogoSekolah] = useState(true);
    const [selectedChapter, setSelectedChapter] = useState<string>(
      initialChapterIndex === 'ALL' ? 'ALL' : String(initialChapterIndex)
    );
    const [isExporting, setIsExporting] = useState(false);

    const allSheets = useMemo<FlattenedKospSheet[]>(() => {
      const result: FlattenedKospSheet[] = [];
      (pages || []).forEach((page, chapterIdx) => {
        const isCover =
          chapterIdx === 0 || /sampul|cover/i.test(page.label || '');
        const parts = (page.html || '').split(PAGEBREAK_REGEX);
        let subIdx = 0;

        parts.forEach((part) => {
          const cleaned = sanitizeKospSheetHtml(part, true);
          if (cleaned) {
            result.push({
              chapterIndex: chapterIdx,
              chapterLabel: page.label || `Halaman ${chapterIdx + 1}`,
              subIndex: subIdx,
              isCover: isCover && subIdx === 0,
              html: cleaned,
            });
            subIdx++;
          }
        });
      });
      return result;
    }, [pages]);

    const visibleSheets = useMemo(() => {
      if (selectedChapter === 'ALL') return allSheets;
      const targetIdx = Number(selectedChapter);
      return allSheets.filter((s) => s.chapterIndex === targetIdx);
    }, [allSheets, selectedChapter]);

    const handleDownloadPdf = async () => {
      if (visibleSheets.length === 0) {
        toast.error('Tidak ada lembar dokumen KOSP untuk diunduh.');
        return;
      }

      const toastId = 'kosp-pdf-export';
      try {
        setIsExporting(true);
        toast.loading(`Menyiapkan PDF KOSP (${visibleSheets.length} lembar)...`, { id: toastId });

        const suffix =
          selectedChapter === 'ALL'
            ? ''
            : `_${(pages[Number(selectedChapter)]?.label || 'Bab').slice(0, 30)}`;

        await downloadPrintSheetsAsPdf({
          fileName: `${documentTitle}${suffix}`,
          orientation: 'portrait',
          containerEl: containerRef.current,
          scale: 2,
          quality: 0.88,
          onProgress: (cur, total) => {
            toast.loading(`Merender PDF KOSP (${cur}/${total})...`, { id: toastId });
          },
        });

        toast.success('Dokumen PDF KOSP berhasil diunduh (True WYSIWYG)', { id: toastId });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal mengekspor PDF KOSP';
        toast.error(msg, { id: toastId });
      } finally {
        setIsExporting(false);
      }
    };

    if (!isOpen) return null;

    const subHeaderControls = (
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Opsi Tampilkan / Hilangkan Kop Surat */}
          <button
            type="button"
            onClick={() => setShowKop((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
              showKop
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {showKop ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{showKop ? 'Kop Surat: Tampil' : 'Kop Surat: Disembunyikan'}</span>
          </button>

          {showKop && (
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipKopOnCover}
                onChange={(e) => setSkipKopOnCover(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-indigo-600"
              />
              <span>Tanpa Kop di Sampul</span>
            </label>
          )}
        </div>

        {/* Filter Cetak Semua / Bab Tertentu */}
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            value={selectedChapter}
            onChange={(e) => setSelectedChapter(e.target.value)}
            aria-label="Pilih Bab KOSP untuk dicetak"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[260px]"
          >
            <option value="ALL">Semua Bab ({allSheets.length} Lembar)</option>
            {pages?.map((p, idx) => (
              <option key={`${p.label}-${idx}`} value={String(idx)}>
                {idx + 1}. {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    );

    return (
      <UniversalDocumentModal
        isOpen={isOpen}
        onClose={onClose}
        title={
          <span className="inline-flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-600" />
            <span>{documentTitle}</span>
          </span>
        }
        subtitle={
          tahunPelajaranNama
            ? `Tahun Pelajaran ${tahunPelajaranNama} • ${visibleSheets.length} Lembar A4`
            : `${visibleSheets.length} Lembar A4`
        }
        orientation="portrait"
        size="5xl"
        allowLogoToggles={showKop}
        showLogoDaerah={showLogoDaerah}
        showLogoSekolah={showLogoSekolah}
        onToggleLogoDaerah={setShowLogoDaerah}
        onToggleLogoSekolah={setShowLogoSekolah}
        onPrint={() => window.print()}
        onDownloadPdf={() => void handleDownloadPdf()}
        downloadPdfText={isExporting ? 'Mengekspor PDF...' : 'Unduh PDF'}
        subHeader={subHeaderControls}
        defaultWaFilename={`${documentTitle}.pdf`}
        defaultWaCaption={`Dokumen ${documentTitle}${schoolName ? ` — ${schoolName}` : ''}`}
      >
        <style>{`
          .kosp-print-content {
            font-family: Arial, 'Liberation Sans', sans-serif;
            font-size: 10.5pt;
            line-height: 1.5;
            color: #0f172a;
            letter-spacing: normal;
          }
          .kosp-print-content h1,
          .kosp-print-content h2,
          .kosp-print-content h3,
          .kosp-print-content h4 {
            color: #0f172a;
            letter-spacing: normal;
          }
          .kosp-print-content table {
            width: 100%;
            border-collapse: collapse;
            margin: 8px 0;
            font-size: 9.5pt;
          }
          .kosp-print-content th,
          .kosp-print-content td {
            border: 1px solid #334155;
            padding: 5px 7px;
            vertical-align: top;
          }
          .kosp-print-content th {
            background-color: #f1f5f9;
            font-weight: 700;
            color: #0f172a;
          }
          .kosp-print-content img {
            max-width: 100%;
            height: auto;
          }
        `}</style>

        <div ref={containerRef} className="space-y-6">
          {visibleSheets?.map((sheet, idx) => {
            const shouldRenderKop = showKop && !(skipKopOnCover && sheet.isCover);
            return (
              <PrintDocumentSheet
                key={`${sheet.chapterIndex}-${sheet.subIndex}-${idx}`}
                orientation="portrait"
                pageNumber={idx + 1}
                totalPages={visibleSheets.length}
                footerText={
                  sheet.isCover
                    ? ''
                    : `${documentTitle} • ${sheet.chapterLabel}`
                }
              >
                <div style={{ letterSpacing: 'normal' }}>
                  {shouldRenderKop && (
                    <div className="mb-4">
                      <PrintHeader
                        variant="portrait"
                        showLogoDaerah={showLogoDaerah}
                        showLogoSekolah={showLogoSekolah}
                      />
                    </div>
                  )}
                  <div
                    className="kosp-print-content"
                    dangerouslySetInnerHTML={{ __html: sheet.html }}
                  />
                </div>
              </PrintDocumentSheet>
            );
          })}
        </div>
      </UniversalDocumentModal>
    );
  }
);

KospPrintModal.displayName = 'KospPrintModal';
export default KospPrintModal;
