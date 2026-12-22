import React, { useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
} from '@/components/ui/PrintHeader';
import { Edit2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export interface SuratKeluarPrintDocument {
  id?: string;
  nomor_surat?: string;
  judul?: string;
  tujuan_surat?: string;
  tanggal_surat?: string;
  kategori_surat?: string;
  isi_ringkas?: string;
  status?: string;
}

interface SuratKeluarPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: SuratKeluarPrintDocument | null;
  onEdit?: () => void;
}

/**
 * Konversi isi surat (baik HTML dari TinyMCE maupun plain-text lama)
 * menjadi HTML rapi siap cetak di dalam PrintDocumentSheet.
 */
function normalizeLetterBodyHtml(raw?: string): string {
  const content = (raw || '').trim();
  if (!content) {
    return '<p style="color:#64748b;font-style:italic;">Belum ada redaksi isi surat.</p>';
  }
  if (/<[a-z][\s\S]*>/i.test(content)) {
    return content;
  }
  return content
    .split(/\r?\n\r?\n/)
    .map((para) => `<p style="margin:0 0 10px 0;">${para.replace(/\r?\n/g, '<br/>')}</p>`)
    .join('');
}

export const SuratKeluarPrintModal: React.FC<SuratKeluarPrintModalProps> = ({
  isOpen,
  onClose,
  document: docData,
  onEdit,
}) => {
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const safeBodyHtml = useMemo(
    () => normalizeLetterBodyHtml(docData?.isi_ringkas),
    [docData?.isi_ringkas]
  );

  const buildPdfBlob = useCallback(async (): Promise<Blob | null> => {
    const deskCanvas = document.getElementById('print-desk-canvas-area');
    const prevZoom = deskCanvas ? deskCanvas.style.zoom : '';

    try {
      // LANGKAH 2: Matikan zoom DOM riil & paksa reflow sinkron
      if (deskCanvas) {
        deskCanvas.style.zoom = '1';
        deskCanvas.style.transform = 'none';
        void deskCanvas.offsetHeight;
      }

      // LANGKAH 3: Tunggu rasterisasi font & jeda settle repaint tick 120ms
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      await new Promise((resolve) => setTimeout(resolve, 120));

      const sheetElements = document.querySelectorAll<HTMLElement>('.print-sheet');
      if (!sheetElements || sheetElements.length === 0) {
        return null;
      }

      const html2canvas = (await import('html2canvas-pro')).default;
      const { jsPDF } = await import('jspdf');

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pdfWidth = 210;

      for (let i = 0; i < sheetElements.length; i++) {
        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        const sheetElement = sheetElements[i];

        // LANGKAH 4: Render canvas dengan onclone sanitizer (Anti-Kerning Collapse)
        const canvas = await html2canvas(sheetElement, {
          scale: 2.0,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          logging: false,
          onclone: (clonedDoc) => {
            const clonedDesk = clonedDoc.getElementById('print-desk-canvas-area');
            if (clonedDesk) {
              clonedDesk.style.zoom = '1';
              clonedDesk.style.transform = 'none';
            }
            const clonedSheets = clonedDoc.querySelectorAll<HTMLElement>('.print-sheet');
            clonedSheets.forEach((s) => {
              s.style.zoom = '1';
              s.style.transform = 'none';
              s.style.letterSpacing = 'normal';
              s.style.fontVariantLigatures = 'none';
              s.style.border = 'none';
              s.style.boxShadow = 'none';
              s.style.outline = 'none';
            });
          },
        });

        // LANGKAH 5: Preservasi Rasio Aspek (Anti-Gepeng & Anti-Bloat)
        const imgData = canvas.toDataURL('image/jpeg', 0.88);
        const canvasRatio = canvas.height / canvas.width;
        const imgHeight = pdfWidth * canvasRatio;
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, imgHeight, undefined, 'FAST');
      }

      return pdf.output('blob');
    } finally {
      if (deskCanvas) {
        deskCanvas.style.zoom = prevZoom;
      }
    }
  }, []);

  const handleDownloadPdf = useCallback(async () => {
    if (!docData || isExportingPdf) return;
    setIsExportingPdf(true);
    toast.loading('Menyiapkan dokumen PDF True WYSIWYG...', { id: 'surat-keluar-pdf' });

    try {
      const blob = await buildPdfBlob();
      if (!blob) {
        toast.error('Lembar dokumen tidak ditemukan', { id: 'surat-keluar-pdf' });
        return;
      }

      const safeTitle = (docData.judul || docData.nomor_surat || 'Surat_Keluar')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 60);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success('Dokumen PDF berhasil diunduh!', { id: 'surat-keluar-pdf' });
    } catch (err) {
      console.error('[SuratKeluarPrintModal] PDF export failed:', err);
      toast.error('Gagal mengekspor PDF surat keluar', { id: 'surat-keluar-pdf' });
    } finally {
      setIsExportingPdf(false);
    }
  }, [docData, isExportingPdf, buildPdfBlob]);

  if (!isOpen || !docData) return null;

  const docTitle = docData.judul || 'Surat Keluar Resmi';
  const docSubtitle = [
    docData.nomor_surat ? `No: ${docData.nomor_surat}` : null,
    docData.tujuan_surat ? `Tujuan: ${docData.tujuan_surat}` : null,
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={docTitle}
      subtitle={docSubtitle || 'Pratinjau Cetak Surat Keluar Resmi (Kop Universal)'}
      size="5xl"
      orientation="portrait"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={() => setShowLogoDaerah((prev) => !prev)}
      onToggleLogoSekolah={() => setShowLogoSekolah((prev) => !prev)}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExportingPdf ? 'Memproses PDF...' : 'Unduh PDF'}
      allowSendWa={true}
      onGenerateWaPdf={async () => {
        const blob = await buildPdfBlob();
        if (!blob) throw new Error('Gagal menyiapkan PDF');
        return blob;
      }}
      defaultWaFilename={`${(docData.judul || 'Surat_Keluar').replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`}
      defaultWaCaption={`Yth. ${docData.tujuan_surat || 'Penerima'}, berikut kami sampaikan dokumen resmi *${docTitle}*${docData.nomor_surat ? ` (No: ${docData.nomor_surat})` : ''}.`}
      extraActions={
        onEdit ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onEdit}
            className="gap-1.5 text-xs font-semibold"
          >
            <Edit2 className="w-3.5 h-3.5" />
            Edit Redaksi
          </Button>
        ) : undefined
      }
    >
      <PrintDocumentSheet
        orientation="portrait"
        pageNumber={1}
        totalPages={1}
        footerText={docData.nomor_surat ? `Dokumen Resmi • ${docData.nomor_surat}` : 'Dokumen Resmi Sekolah'}
      >
        {/* Kop Surat Bawaan Universal Document Printing */}
        <PrintHeader
          variant="portrait"
          showLogoDaerah={showLogoDaerah}
          showLogoSekolah={showLogoSekolah}
        />

        {/* Redaksi Isi Surat (Hasil Edit) */}
        <div
          className="mt-4 text-slate-900 surat-keluar-body-content"
          style={{
            fontFamily: "'Times New Roman', Times, serif",
            fontSize: '12pt',
            lineHeight: 1.55,
            letterSpacing: 'normal',
          }}
          dangerouslySetInnerHTML={{ __html: safeBodyHtml }}
        />

        <style>{`
          .surat-keluar-body-content,
          .surat-keluar-body-content p,
          .surat-keluar-body-content div,
          .surat-keluar-body-content td,
          .surat-keluar-body-content th,
          .surat-keluar-body-content li {
            font-family: 'Times New Roman', Times, Georgia, serif !important;
            font-size: 12pt;
            line-height: 1.5;
            color: #0f172a;
          }
          .surat-keluar-body-content p {
            margin: 0 0 8px 0;
          }
          .surat-keluar-body-content table {
            width: 100%;
            border-collapse: collapse;
            margin: 8px 0;
          }
          .surat-keluar-body-content table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) th,
          .surat-keluar-body-content table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) td {
            border: 1px solid #334155;
            padding: 5px 8px;
            vertical-align: top;
          }
          .surat-keluar-body-content table.surat-kv-table,
          .surat-keluar-body-content table.surat-kv-table td,
          .surat-keluar-body-content table.surat-ttd-table,
          .surat-keluar-body-content table.surat-ttd-table td,
          .surat-keluar-body-content table[data-borderless="true"],
          .surat-keluar-body-content table[data-borderless="true"] td {
            border: none !important;
            vertical-align: top;
          }
          .surat-keluar-body-content ul,
          .surat-keluar-body-content ol {
            padding-left: 22px;
            margin: 6px 0 10px 0;
          }
          .surat-keluar-body-content li {
            margin-bottom: 4px;
          }
        `}</style>
      </PrintDocumentSheet>
    </UniversalDocumentModal>
  );
};
