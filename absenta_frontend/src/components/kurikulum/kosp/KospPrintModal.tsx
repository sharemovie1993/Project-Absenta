import React, { useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, FileText, Layers } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
} from '@/components/ui/PrintHeader';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import {
  StrukturKurikulumDocumentSheet,
  type StrukturKurikulumJurusanMeta,
  type StrukturKurikulumRawItem,
} from '@/components/kurikulum/struktur/StrukturKurikulumDocumentSheet';
import { KalenderAkademikDocumentSheet } from '@/components/kurikulum/kalender/KalenderAkademikDocumentSheet';
import type { CalendarEvent } from '@/components/kurikulum/kalender/EventFormModal';
import {
  DistribusiJamPelajaranDocumentSheet,
  resolveActiveShiftsForPrint,
} from '@/components/kurikulum/jam-kbm/DistribusiJamPelajaranDocumentSheet';
import type { ShiftConfig, ShiftItem } from '@/components/kurikulum/jam-kbm/JamKBMTypes';
import type { WordEditorPage } from '@/components/common/WordEditorModal';
import type { Jurusan, StrukturKurikulum } from '@/types/academic';

export interface KospPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle?: string;
  tahunPelajaranId?: string;
  tahunPelajaranNama?: string;
  schoolName?: string;
  kotaSekolah?: string;
  jenjang?: string;
  pages: WordEditorPage[];
  jurusanList?: Jurusan[];
  mappingAllData?: StrukturKurikulum[];
  kalenderEvents?: CalendarEvent[];
  shiftJamPelajaran?: ShiftConfig | null;
  namaKepalaSekolah?: string;
  nipKepalaSekolah?: string;
  wakasekKurikulum?: string;
  nipWakasekKurikulum?: string;
  initialChapterIndex?: number | 'ALL';
}

type KospRenderItem =
  | {
      kind: 'html';
      chapterIndex: number;
      chapterLabel: string;
      subIndex: number;
      isCover: boolean;
      html: string;
    }
  | {
      kind: 'struktur_kurikulum';
      chapterIndex: number;
      chapterLabel: string;
      jurusan: StrukturKurikulumJurusanMeta;
    }
  | {
      kind: 'kalender_akademik';
      chapterIndex: number;
      chapterLabel: string;
      semester: 'ganjil' | 'genap';
    }
  | {
      kind: 'jam_kbm';
      chapterIndex: number;
      chapterLabel: string;
      shift: ShiftItem;
      isMultiShift: boolean;
    };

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
    tahunPelajaranId,
    tahunPelajaranNama = '',
    schoolName = '',
    kotaSekolah = 'Purwakarta',
    jenjang = 'SMK',
    pages,
    jurusanList = [],
    mappingAllData = [],
    kalenderEvents = [],
    shiftJamPelajaran = null,
    namaKepalaSekolah = 'Kepala Sekolah',
    nipKepalaSekolah = '-',
    wakasekKurikulum = 'Wakasek Bidang Kurikulum',
    nipWakasekKurikulum = '-',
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

    const normalizedJurusans = useMemo<StrukturKurikulumJurusanMeta[]>(() => {
      return (jurusanList || [])?.map((j) => ({
        id: j.id,
        nama: j.nama,
        kode: j.kode,
        singkatan: j.singkatan,
        program_keahlian: (j as unknown as { program_keahlian?: string | null }).program_keahlian ?? null,
        bidang_keahlian: (j as unknown as { bidang_keahlian?: string | null }).bidang_keahlian ?? null,
        ProgramKeahlian: (
          j as unknown as {
            ProgramKeahlian?: { nama?: string; bidang_keahlian?: string } | null;
          }
        ).ProgramKeahlian ?? null,
      }));
    }, [jurusanList]);

    const normalizedMappingData = useMemo<StrukturKurikulumRawItem[]>(() => {
      return (mappingAllData || []) as unknown as StrukturKurikulumRawItem[];
    }, [mappingAllData]);

    const activeJamKbm = useMemo(
      () => resolveActiveShiftsForPrint(shiftJamPelajaran),
      [shiftJamPelajaran]
    );

    const allSheets = useMemo<KospRenderItem[]>(() => {
      const result: KospRenderItem[] = [];
      (pages || []).forEach((page, chapterIdx) => {
        const label = page.label || `Halaman ${chapterIdx + 1}`;
        const isStrukturChapter = /struktur\s+kurikulum/i.test(label);
        const isKalenderChapter = /kalender\s+pendidikan|kalender\s+akademik|kaldik/i.test(label);
        const isJamKbmChapter = /alokasi\s+jam|jam\s+kbm|distribusi\s+jam/i.test(label);

        // Reuse komponen resmi StrukturKurikulumDocumentSheet (1 lembar per jurusan)
        if (isStrukturChapter && normalizedJurusans.length > 0) {
          normalizedJurusans.forEach((jurusan) => {
            result.push({
              kind: 'struktur_kurikulum',
              chapterIndex: chapterIdx,
              chapterLabel: label,
              jurusan,
            });
          });
          return;
        }

        // Reuse komponen resmi KalenderAkademikDocumentSheet (2 lembar: Ganjil & Genap)
        if (isKalenderChapter) {
          result.push({
            kind: 'kalender_akademik',
            chapterIndex: chapterIdx,
            chapterLabel: label,
            semester: 'ganjil',
          });
          result.push({
            kind: 'kalender_akademik',
            chapterIndex: chapterIdx,
            chapterLabel: label,
            semester: 'genap',
          });
          return;
        }

        // Reuse komponen resmi DistribusiJamPelajaranDocumentSheet (Dinamis: 1 lembar Single Shift / 2 lembar Multi Shift)
        if (isJamKbmChapter) {
          activeJamKbm.shifts.forEach((shift) => {
            result.push({
              kind: 'jam_kbm',
              chapterIndex: chapterIdx,
              chapterLabel: label,
              shift,
              isMultiShift: activeJamKbm.isMultiShift,
            });
          });
          return;
        }

        const isCover = chapterIdx === 0 || /sampul|cover/i.test(label);
        const parts = (page.html || '').split(PAGEBREAK_REGEX);
        let subIdx = 0;

        parts.forEach((part) => {
          const cleaned = sanitizeKospSheetHtml(part, true);
          if (cleaned) {
            result.push({
              kind: 'html',
              chapterIndex: chapterIdx,
              chapterLabel: label,
              subIndex: subIdx,
              isCover: isCover && subIdx === 0,
              html: cleaned,
            });
            subIdx++;
          }
        });
      });
      return result;
    }, [pages, normalizedJurusans, activeJamKbm]);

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
            if (sheet.kind === 'struktur_kurikulum') {
              return (
                <StrukturKurikulumDocumentSheet
                  key={`struktur-${sheet.jurusan.id || sheet.jurusan.nama}-${idx}`}
                  mappingData={normalizedMappingData}
                  selectedJurusan={sheet.jurusan}
                  allJurusans={normalizedJurusans}
                  tahunPelajaranNama={tahunPelajaranNama}
                  tahunPelajaranId={tahunPelajaranId}
                  jenjang={jenjang}
                  showKop={showKop}
                  showLogoDaerah={showLogoDaerah}
                  showLogoSekolah={showLogoSekolah}
                  wakaKurikulumNama={wakasekKurikulum}
                  wakaKurikulumNip={nipWakasekKurikulum}
                  kepalaSekolahNama={namaKepalaSekolah}
                  kepalaSekolahNip={nipKepalaSekolah}
                  kotaTitimangsa={kotaSekolah}
                  pageNumber={idx + 1}
                  totalPages={visibleSheets.length}
                />
              );
            }

            if (sheet.kind === 'kalender_akademik') {
              return (
                <KalenderAkademikDocumentSheet
                  key={`kaldik-${sheet.semester}-${idx}`}
                  semester={sheet.semester}
                  events={kalenderEvents}
                  tahunPelajaranNama={tahunPelajaranNama}
                  tahunPelajaranId={tahunPelajaranId}
                  showKop={showKop}
                  showLogoDaerah={showLogoDaerah}
                  showLogoSekolah={showLogoSekolah}
                  wakaKurikulumNama={wakasekKurikulum}
                  wakaKurikulumNip={nipWakasekKurikulum}
                  kepalaSekolahNama={namaKepalaSekolah}
                  kepalaSekolahNip={nipKepalaSekolah}
                  kotaTitimangsa={kotaSekolah}
                  pageNumber={idx + 1}
                  totalPages={visibleSheets.length}
                />
              );
            }

            if (sheet.kind === 'jam_kbm') {
              return (
                <DistribusiJamPelajaranDocumentSheet
                  key={`jam-kbm-${sheet.shift.id || sheet.shift.name}-${idx}`}
                  shift={sheet.shift}
                  isMultiShift={sheet.isMultiShift}
                  tahunPelajaranNama={tahunPelajaranNama}
                  tahunPelajaranId={tahunPelajaranId}
                  showKop={showKop}
                  showLogoDaerah={showLogoDaerah}
                  showLogoSekolah={showLogoSekolah}
                  wakaKurikulumNama={wakasekKurikulum}
                  wakaKurikulumNip={nipWakasekKurikulum}
                  kepalaSekolahNama={namaKepalaSekolah}
                  kepalaSekolahNip={nipKepalaSekolah}
                  kotaTitimangsa={kotaSekolah}
                  pageNumber={idx + 1}
                  totalPages={visibleSheets.length}
                />
              );
            }

            const shouldRenderKop = showKop && !(skipKopOnCover && sheet.isCover);
            return (
              <PrintDocumentSheet
                key={`${sheet.chapterIndex}-${sheet.subIndex}-${idx}`}
                orientation="portrait"
                pageNumber={idx + 1}
                totalPages={visibleSheets.length}
                footerText={
                  sheet.isCover ? '' : `${documentTitle} • ${sheet.chapterLabel}`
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
