import React, { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  usePrintHeaderData,
  normalizeStudentIdentity,
} from '@/components/ui/PrintHeader';
import {
  bukuIndukApi,
  bukuIndukQueryKeys,
} from '@/api/academic/buku-induk.api';
import { BukuIndukSheet1 } from './BukuIndukSheet1';
import { BukuIndukSheet2 } from './BukuIndukSheet2';
import { BukuIndukSheet3 } from './BukuIndukSheet3';
import { BukuIndukSheet4 } from './BukuIndukSheet4';
import { generateBukuIndukPdf } from '@/utils/print/modules/pdfBukuInduk';
import { capturePrintSheetsToPdfBlob, sanitizePdfFileName } from '@/utils/print/capturePrintSheetsToPdf';
import { printPdfBlobUrl, downloadPdfBlobUrl } from '@/utils/print/printPdfBlob';
import { toast } from 'react-hot-toast';

interface BukuIndukPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  siswaId: string;
}

export const BukuIndukPrintModal: React.FC<BukuIndukPrintModalProps> = ({
  isOpen,
  onClose,
  siswaId,
}) => {
  const { tenantInfo } = usePrintHeaderData();
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: bukuIndukQueryKeys.detail(siswaId),
    queryFn: () => bukuIndukApi.getDetail(siswaId),
    enabled: isOpen && Boolean(siswaId),
  });

  const siswa = data?.data;
  const normalizedStudent = siswa ? normalizeStudentIdentity(siswa) : null;

  const producePdf = useCallback(
    async (mode: 'print' | 'download') => {
      if (!siswa) return;
      if (mode === 'print') {
        if (isPrinting) return;
        setIsPrinting(true);
      } else {
        if (isDownloading) return;
        setIsDownloading(true);
      }

      const defaultFileName = sanitizePdfFileName(
        `Buku_Induk_${normalizedStudent?.nama || siswa.nama_siswa || 'Siswa'}_${normalizedStudent?.nis || siswa.nis || ''}`
      );

      try {
        const containerEl = document.getElementById('print-desk-canvas-area');
        if (containerEl) {
          const captured = await capturePrintSheetsToPdfBlob(containerEl, {
            orientation: 'portrait',
            fileName: defaultFileName,
          });
          const blobUrl = URL.createObjectURL(captured.blob);
          if (mode === 'print') {
            printPdfBlobUrl(blobUrl, { fileName: captured.fileName });
          } else {
            downloadPdfBlobUrl(blobUrl, captured.fileName);
          }
          return;
        }

        // Fallback programmatic PDF bila DOM canvas belum siap
        const { blobUrl, filename } = await generateBukuIndukPdf(siswa, tenantInfo);
        if (mode === 'print') {
          printPdfBlobUrl(blobUrl, { fileName: filename });
        } else {
          downloadPdfBlobUrl(blobUrl, filename);
        }
      } catch (err) {
        console.error('[BukuInduk] PDF generation failed:', err);
        toast.error(`Gagal menyiapkan PDF Buku Induk untuk ${mode === 'print' ? 'dicetak' : 'diunduh'}.`);
      } finally {
        if (mode === 'print') setIsPrinting(false);
        else setIsDownloading(false);
      }
    },
    [siswa, normalizedStudent, tenantInfo, isPrinting, isDownloading]
  );

  const handlePrint = useCallback(() => producePdf('print'), [producePdf]);
  const handleDownload = useCallback(() => producePdf('download'), [producePdf]);

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Buku Induk Siswa${normalizedStudent ? ` — ${normalizedStudent.nama}` : ''}`}
      subtitle={
        normalizedStudent
          ? `NIS: ${normalizedStudent.nis} | NISN: ${normalizedStudent.nisn || '-'} | ${normalizedStudent.namaKelas} | ${normalizedStudent.namaJurusan}`
          : undefined
      }
      allowLogoToggles={true}
      orientation="portrait"
      onPrint={siswa ? handlePrint : undefined}
      printButtonText={isPrinting ? 'Menyiapkan...' : 'Cetak'}
      onDownloadPdf={siswa ? handleDownload : undefined}
      downloadPdfText={isDownloading ? 'Menyusun PDF...' : 'Unduh PDF'}
    >
      <div className="flex flex-col gap-8">
        {isLoading ? (
          <div className="flex items-center justify-center h-[600px]">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            <span className="ml-3 text-sm text-slate-500">Memuat data buku induk...</span>
          </div>
        ) : siswa ? (
          <>
            {/* Sheet 1: Identitas Pribadi & Orang Tua/Wali */}
            <PrintDocumentSheet pageNumber={1} totalPages={4} footerText="Buku Induk Siswa">
              <PrintHeader documentTitle="BUKU INDUK PESERTA DIDIK" tenantInfo={tenantInfo} />
              <BukuIndukSheet1 siswa={siswa} />
            </PrintDocumentSheet>

            {/* Sheet 2: Riwayat Pendidikan & Prestasi */}
            <PrintDocumentSheet pageNumber={2} totalPages={4} footerText="Buku Induk Siswa">
              <PrintHeader documentTitle="BUKU INDUK PESERTA DIDIK" tenantInfo={tenantInfo} />
              <BukuIndukSheet2 siswa={siswa} />
            </PrintDocumentSheet>

            {/* Sheet 3: Nilai Semester 1-3, P5, Eskul */}
            <PrintDocumentSheet pageNumber={3} totalPages={4} footerText="Buku Induk Siswa">
              <PrintHeader documentTitle="BUKU INDUK PESERTA DIDIK" tenantInfo={tenantInfo} />
              <BukuIndukSheet3 siswa={siswa} />
            </PrintDocumentSheet>

            {/* Sheet 4: Nilai Semester 4-6+, PKL, UKK, Kelulusan, Tracer */}
            <PrintDocumentSheet pageNumber={4} totalPages={4} footerText="Buku Induk Siswa">
              <PrintHeader documentTitle="BUKU INDUK PESERTA DIDIK" tenantInfo={tenantInfo} />
              <BukuIndukSheet4 siswa={siswa} tenantInfo={tenantInfo} />
            </PrintDocumentSheet>
          </>
        ) : (
          <div className="flex items-center justify-center h-[300px] text-slate-400 text-sm">
            Data siswa tidak ditemukan
          </div>
        )}
      </div>
    </UniversalDocumentModal>
  );
};
