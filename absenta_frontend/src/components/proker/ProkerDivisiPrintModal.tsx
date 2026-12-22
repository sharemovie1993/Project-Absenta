import React, { useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import { UniversalDocumentModal } from '@/components/ui/UniversalDocumentModal';
import { PrintDocumentSheet } from '@/components/ui/PrintDocumentSheet';
import { PrintHeader } from '@/components/ui/PrintHeader';
import { UniversalDocumentSignatures } from '@/components/ui/UniversalDocumentSignatures';
import type { ProkerDivisiItem } from '@/api/proker-divisi.api';

interface ProkerDivisiPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  divisionLabel: string;
  unitRoleTitle: string;
  tahunAjaranLabel?: string;
  items: ProkerDivisiItem[];
}

const ACADEMIC_MONTHS = [
  { num: 7, short: 'Jul' },
  { num: 8, short: 'Agt' },
  { num: 9, short: 'Sep' },
  { num: 10, short: 'Okt' },
  { num: 11, short: 'Nov' },
  { num: 12, short: 'Des' },
  { num: 1, short: 'Jan' },
  { num: 2, short: 'Feb' },
  { num: 3, short: 'Mar' },
  { num: 4, short: 'Apr' },
  { num: 5, short: 'Mei' },
  { num: 6, short: 'Jun' },
];

export const ProkerDivisiPrintModal: React.FC<ProkerDivisiPrintModalProps> = ({
  isOpen,
  onClose,
  divisionLabel,
  unitRoleTitle,
  tahunAjaranLabel,
  items,
}) => {
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const handleDownloadPdf = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    toast.loading('Menyiapkan PDF Program Kerja Resmi...', { id: 'proker-pdf' });

    const deskCanvas = document.getElementById('print-desk-canvas-area');
    const prevZoom = deskCanvas ? deskCanvas.style.zoom : '';
    try {
      if (deskCanvas) {
        deskCanvas.style.zoom = '1';
        deskCanvas.style.transform = 'none';
        void deskCanvas.offsetHeight;
      }
      if (document.fonts?.ready) await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 120));

      const sheets = document.querySelectorAll<HTMLElement>('.print-sheet');
      if (!sheets.length) return;

      const html2canvas = (await import('html2canvas-pro')).default;
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
      const pdfWidth = 297;

      for (let i = 0; i < sheets.length; i++) {
        if (i > 0) pdf.addPage('a4', 'landscape');
        const canvas = await html2canvas(sheets[i], {
          scale: 2.0,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          logging: false,
          onclone: (clonedDoc) => {
            const cd = clonedDoc.getElementById('print-desk-canvas-area');
            if (cd) {
              cd.style.zoom = '1';
              cd.style.transform = 'none';
            }
            clonedDoc.querySelectorAll<HTMLElement>('.print-sheet').forEach((s) => {
              s.style.zoom = '1';
              s.style.transform = 'none';
              s.style.letterSpacing = 'normal';
              s.style.fontVariantLigatures = 'none';
              s.style.border = 'none';
              s.style.boxShadow = 'none';
            });
          },
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.88);
        const imgHeight = pdfWidth * (canvas.height / canvas.width);
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, imgHeight, undefined, 'FAST');
      }

      const safeName = `Program_Kerja_${divisionLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
      pdf.save(safeName);
      toast.success('PDF Program Kerja berhasil diunduh!', { id: 'proker-pdf' });
    } catch {
      toast.error('Gagal mengekspor PDF', { id: 'proker-pdf' });
    } finally {
      if (deskCanvas) deskCanvas.style.zoom = prevZoom;
      setIsExporting(false);
    }
  }, [divisionLabel, isExporting]);

  if (!isOpen) return null;

  const totalAnggaran = items.reduce((acc, it) => acc + Number(it.estimasi_anggaran || 0), 0);

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Program Kerja — ${divisionLabel}`}
      subtitle={`Matriks Program Kerja Resmi ${tahunAjaranLabel ? `Tahun Pelajaran ${tahunAjaranLabel}` : ''}`}
      size="5xl"
      orientation="landscape"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={() => setShowLogoDaerah((p) => !p)}
      onToggleLogoSekolah={() => setShowLogoSekolah((p) => !p)}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExporting ? 'Memproses PDF...' : 'Unduh PDF'}
    >
      <PrintDocumentSheet
        orientation="landscape"
        pageNumber={1}
        totalPages={1}
        footerText={`Dokumen Resmi Program Kerja • ${divisionLabel}`}
      >
        <PrintHeader
          variant="landscape"
          showLogoDaerah={showLogoDaerah}
          showLogoSekolah={showLogoSekolah}
        />

        <div className="proker-print-root mt-3 text-slate-900">
          <div className="text-center mb-4">
            <h2 className="text-[13pt] font-bold uppercase tracking-wide underline">
              MATRIKS PROGRAM KERJA {divisionLabel.toUpperCase()}
            </h2>
            {tahunAjaranLabel && (
              <p className="text-[10.5pt] mt-0.5">Tahun Pelajaran {tahunAjaranLabel}</p>
            )}
          </div>

          <table className="w-full border-collapse text-[9pt]">
            <thead>
              <tr className="bg-slate-100">
                <th rowSpan={2} className="border border-slate-800 px-1.5 py-1.5 w-[28px] text-center">No</th>
                <th rowSpan={2} className="border border-slate-800 px-2 py-1.5 text-left">Program &amp; Tujuan</th>
                <th rowSpan={2} className="border border-slate-800 px-2 py-1.5 text-left w-[15%]">Indikator Keberhasilan</th>
                <th rowSpan={2} className="border border-slate-800 px-1.5 py-1.5 text-left w-[11%]">Penanggung Jawab</th>
                <th colSpan={12} className="border border-slate-800 px-1 py-1 text-center">Jadwal Pelaksanaan (Bulan)</th>
                <th rowSpan={2} className="border border-slate-800 px-1.5 py-1.5 text-right w-[9%]">Anggaran (Rp)</th>
                <th rowSpan={2} className="border border-slate-800 px-1.5 py-1.5 text-center w-[6%]">Progres</th>
              </tr>
              <tr className="bg-slate-50">
                {ACADEMIC_MONTHS.map((m) => (
                  <th key={m.num} className="border border-slate-800 px-0.5 py-1 text-center text-[7.5pt] w-[20px]">
                    {m.short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const activeMonths = new Set(
                  (item.bulan_pelaksanaan || '')
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter((n) => !Number.isNaN(n))
                );
                return (
                  <tr key={item.id}>
                    <td className="border border-slate-800 px-1.5 py-1.5 text-center align-top">{idx + 1}</td>
                    <td className="border border-slate-800 px-2 py-1.5 align-top">
                      <div className="font-bold">{item.nama_program}</div>
                      {item.tujuan && <div className="text-[8pt] text-slate-700 mt-0.5">{item.tujuan}</div>}
                    </td>
                    <td className="border border-slate-800 px-2 py-1.5 align-top text-[8.5pt]">
                      {item.indikator_keberhasilan || '-'}
                    </td>
                    <td className="border border-slate-800 px-1.5 py-1.5 align-top text-[8.5pt]">
                      {item.penanggung_jawab || '-'}
                    </td>
                    {ACADEMIC_MONTHS.map((m) => (
                      <td
                        key={m.num}
                        className={`border border-slate-800 text-center align-middle font-bold ${
                          activeMonths.has(m.num) ? 'bg-slate-800 text-white' : ''
                        }`}
                      >
                        {activeMonths.has(m.num) ? '✓' : ''}
                      </td>
                    ))}
                    <td className="border border-slate-800 px-1.5 py-1.5 text-right align-top whitespace-nowrap">
                      {item.estimasi_anggaran > 0
                        ? item.estimasi_anggaran.toLocaleString('id-ID')
                        : '-'}
                    </td>
                    <td className="border border-slate-800 px-1.5 py-1.5 text-center align-top font-bold">
                      {item.progres_persen}%
                    </td>
                  </tr>
                );
              })}
              {items.length > 0 && (
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={16} className="border border-slate-800 px-2 py-1.5 text-right">
                    Total Estimasi Anggaran
                  </td>
                  <td className="border border-slate-800 px-1.5 py-1.5 text-right whitespace-nowrap">
                    Rp {totalAnggaran.toLocaleString('id-ID')}
                  </td>
                  <td className="border border-slate-800 px-1.5 py-1.5 text-center">
                    {Math.round(items.reduce((s, x) => s + Number(x.progres_persen || 0), 0) / items.length)}%
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="mt-6">
            <UniversalDocumentSignatures
              layout="dual_unit_kepsek"
              unitRoleTitle={unitRoleTitle}
              showTitimangsa={true}
              spacingHeightMm={18}
              fontFamilyClass="[font-family:inherit]"
            />
          </div>
        </div>

        <style>{`
          .proker-print-root,
          .proker-print-root * {
            font-family: 'Times New Roman', Times, Georgia, serif !important;
          }
        `}</style>
      </PrintDocumentSheet>
    </UniversalDocumentModal>
  );
};
