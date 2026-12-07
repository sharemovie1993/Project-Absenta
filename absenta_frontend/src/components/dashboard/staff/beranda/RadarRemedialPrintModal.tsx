import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
} from '@/components/ui/PrintHeader';
import { UniversalDocumentSignatures } from '@/components/ui/UniversalDocumentSignatures';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import {
  capturePrintSheetsToPdfBlob,
  sanitizePdfFileName,
} from '@/utils/print/capturePrintSheetsToPdf';
import type {
  RadarKelasGroup,
  RadarStatusCounts,
} from './TeacherRadarRemedialSubTab';
import type { RadarRemedialItem } from './RemedialQuickModal';

export interface RadarRemedialPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  kelasGroups: RadarKelasGroup[];
  title: string;
  statusFilterLabel: string;
  periodLabel: string;
  scopeLabel: string;
  kkm: number;
  roleMode: 'guru' | 'walas';
  kelasId?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
}

interface PageSectionSlice {
  key: string;
  kelasNama: string;
  mapelNama: string;
  namaGuru?: string;
  kkm: number;
  isContinuation: boolean;
  startIndex: number;
  items: RadarRemedialItem[];
  counts: RadarStatusCounts;
}

interface PageChunk {
  sections: PageSectionSlice[];
  showSignatures: boolean;
}

function getStatusLabel(status: RadarRemedialItem['status']): string {
  if (status === 'needs_remedial') return 'Butuh Remedial';
  if (status === 'unassessed') return 'Belum Ada Nilai';
  return 'Tuntas KKM';
}

export const RadarRemedialPrintModal: React.FC<RadarRemedialPrintModalProps> = ({
  isOpen,
  onClose,
  kelasGroups,
  title,
  statusFilterLabel,
  periodLabel,
  scopeLabel,
  kkm,
  roleMode,
  kelasId,
  tahunPelajaranId,
  semesterId,
}) => {
  const sheetContainerRef = useRef<HTMLDivElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);

  const effectiveKelasId = kelasId || kelasGroups[0]?.kelas_id;

  const signers = useDocumentSigners({
    tahunPelajaranId,
    semesterId,
    kelasId: effectiveKelasId,
    skipFetch: !isOpen,
  });

  const totals = useMemo(() => {
    return kelasGroups.reduce(
      (acc, kg) => {
        acc.total += kg.counts.total;
        acc.needs_remedial += kg.counts.needs_remedial;
        acc.unassessed += kg.counts.unassessed;
        acc.completed += kg.counts.completed;
        return acc;
      },
      { total: 0, needs_remedial: 0, unassessed: 0, completed: 0 },
    );
  }, [kelasGroups]);

  const uniqueTeacherName = useMemo(() => {
    const names = new Set<string>();
    kelasGroups.forEach((kg) => {
      kg.mapelGroups.forEach((mg) => {
        if (mg.nama_guru && mg.nama_guru !== 'Guru Pengajar') {
          names.add(mg.nama_guru);
        }
      });
    });
    return names.size === 1 ? Array.from(names)[0] : '';
  }, [kelasGroups]);

  // Paginasi adaptif untuk lembar fisik A4 Portrait agar baris tidak terpotong & tanda tangan aman
  const pages = useMemo<PageChunk[]>(() => {
    const FIRST_PAGE_BUDGET = 20;
    const NEXT_PAGE_BUDGET = 32;
    const SECTION_HEADER_COST = 2.6;
    const SIGNATURE_COST = 8;

    const flatSections: Array<{
      key: string;
      kelasNama: string;
      mapelNama: string;
      namaGuru?: string;
      kkm: number;
      items: RadarRemedialItem[];
      counts: RadarStatusCounts;
    }> = [];

    kelasGroups.forEach((kg) => {
      kg.mapelGroups.forEach((mg) => {
        if (mg.items.length > 0) {
          flatSections.push({
            key: mg.key,
            kelasNama: kg.nama_kelas,
            mapelNama: mg.nama_mapel,
            namaGuru: mg.nama_guru,
            kkm: mg.kkm,
            items: mg.items,
            counts: mg.counts,
          });
        }
      });
    });

    if (flatSections.length === 0) {
      return [{ sections: [], showSignatures: true }];
    }

    const result: PageChunk[] = [];
    let currentSections: PageSectionSlice[] = [];
    let currentPageIndex = 0;
    let remaining = FIRST_PAGE_BUDGET;

    const pushCurrentPage = () => {
      result.push({ sections: currentSections, showSignatures: false });
      currentSections = [];
      currentPageIndex += 1;
      remaining = NEXT_PAGE_BUDGET;
    };

    flatSections.forEach((section) => {
      let cursor = 0;
      while (cursor < section.items.length) {
        // Pastikan cukup ruang untuk header grup + minimal 1 baris siswa
        if (remaining < SECTION_HEADER_COST + 1.2) {
          pushCurrentPage();
        }

        const availableRows = Math.max(1, Math.floor(remaining - SECTION_HEADER_COST));
        const sliceItems = section.items.slice(cursor, cursor + availableRows);

        currentSections.push({
          key: `${section.key}-p${currentPageIndex}-${cursor}`,
          kelasNama: section.kelasNama,
          mapelNama: section.mapelNama,
          namaGuru: section.namaGuru,
          kkm: section.kkm,
          isContinuation: cursor > 0,
          startIndex: cursor,
          items: sliceItems,
          counts: section.counts,
        });

        remaining -= SECTION_HEADER_COST + sliceItems.length;
        cursor += sliceItems.length;

        if (cursor < section.items.length) {
          pushCurrentPage();
        }
      }
    });

    // Anti-cutoff guard untuk blok tanda tangan di bagian bawah halaman terakhir
    if (remaining >= SIGNATURE_COST) {
      result.push({ sections: currentSections, showSignatures: true });
    } else {
      if (currentSections.length > 0) {
        result.push({ sections: currentSections, showSignatures: false });
      }
      result.push({ sections: [], showSignatures: true });
    }

    return result;
  }, [kelasGroups]);

  const pdfFilename = useMemo(() => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    return sanitizePdfFileName(`Radar_Ketuntasan_${scopeLabel}_${dateStamp}`);
  }, [scopeLabel]);

  const downloadVectorFallbackPdf = async () => {
    const [jspdfMod, autoTableMod] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const JsPdfCtor: any = (jspdfMod as any).jsPDF || (jspdfMod as any).default;
    const autoTable: any = (autoTableMod as any).default || autoTableMod;

    const doc = new JsPdfCtor({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(title.toUpperCase(), pageWidth / 2, 16, { align: 'center' });

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `Periode: ${periodLabel}  |  Cakupan: ${scopeLabel}  |  Filter: ${statusFilterLabel}  |  KKM: ${kkm}`,
      pageWidth / 2,
      22,
      { align: 'center' },
    );

    let cursorY = 28;

    kelasGroups.forEach((kg) => {
      kg.mapelGroups.forEach((mg) => {
        if (cursorY > 250) {
          doc.addPage();
          cursorY = 16;
        }

        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text(
          `${kg.nama_kelas} — ${mg.nama_mapel} (Pengajar: ${mg.nama_guru || 'Guru Pengajar'})`,
          14,
          cursorY,
        );
        cursorY += 2;

        autoTable(doc, {
          startY: cursorY,
          head: [['No', 'NIS', 'Nama Siswa', 'Nilai', 'KKM', 'Status', 'Paraf / Ket.']],
          body: mg.items.map((item, idx) => [
            idx + 1,
            item.nis || '-',
            item.nama_siswa || '-',
            item.nilai_saat_ini !== null && item.nilai_saat_ini !== undefined
              ? String(item.nilai_saat_ini)
              : 'Kosong',
            String(mg.kkm),
            getStatusLabel(item.status),
            '',
          ]),
          theme: 'grid',
          styles: {
            fontSize: 8.5,
            cellPadding: 1.8,
            textColor: [15, 23, 42],
            lineColor: [0, 0, 0],
            lineWidth: 0.2,
          },
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [15, 23, 42],
            fontStyle: 'bold',
            lineColor: [0, 0, 0],
            lineWidth: 0.2,
          },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            1: { cellWidth: 24 },
            3: { halign: 'center', cellWidth: 16 },
            4: { halign: 'center', cellWidth: 14 },
            5: { halign: 'center', cellWidth: 28 },
            6: { cellWidth: 26 },
          },
          margin: { left: 14, right: 14 },
        });

        cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 20) + 7;
      });
    });

    if (cursorY > 230) {
      doc.addPage();
      cursorY = 20;
    }

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`${signers.city}, ${signers.dateStr}`, pageWidth - 14, cursorY + 4, {
      align: 'right',
    });
    doc.text(
      roleMode === 'walas'
        ? signers.walas.personName || 'Wali Kelas'
        : uniqueTeacherName || 'Guru Mata Pelajaran',
      pageWidth - 14,
      cursorY + 24,
      { align: 'right' },
    );

    doc.save(pdfFilename);
  };

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    try {
      setIsExportingPdf(true);
      toast.loading('Menyiapkan berkas PDF Daftar Ketuntasan...', {
        id: 'radar-remedial-pdf',
      });

      if (sheetContainerRef.current) {
        const result = await capturePrintSheetsToPdfBlob(sheetContainerRef.current, {
          orientation: 'portrait',
          fileName: pdfFilename,
          scale: 2,
        });

        const url = URL.createObjectURL(result.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = result.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        await downloadVectorFallbackPdf();
      }

      toast.success('Berkas PDF berhasil diunduh', { id: 'radar-remedial-pdf' });
    } catch {
      try {
        await downloadVectorFallbackPdf();
        toast.success('Berkas PDF berhasil diunduh (Mode Vektor)', {
          id: 'radar-remedial-pdf',
        });
      } catch (fallbackErr: any) {
        toast.error(
          fallbackErr?.message || 'Gagal mengunduh PDF. Silakan gunakan tombol Cetak.',
          { id: 'radar-remedial-pdf' },
        );
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (!isOpen) return null;

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pratinjau Cetak &amp; PDF — Radar Ketuntasan"
      subtitle={`${scopeLabel} • ${periodLabel}`}
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExportingPdf ? 'Menyiapkan...' : 'Unduh PDF'}
      defaultWaFilename={pdfFilename}
      size="5xl"
    >
      <div ref={sheetContainerRef} className="space-y-6">
        {pages.map((page, pageIdx) => (
          <PrintDocumentSheet
            key={`radar-sheet-${pageIdx}`}
            orientation="portrait"
            pageNumber={pageIdx + 1}
            totalPages={pages.length}
            footerText={`${title} • ${scopeLabel} • ${periodLabel}`}
          >
            {pageIdx === 0 && (
              <>
                <PrintHeader
                  showLogoDaerah={showLogoDaerah}
                  showLogoSekolah={showLogoSekolah}
                />

                {/* Judul Resmi */}
                <div className="text-center my-3 pb-2 border-b-2 border-slate-900">
                  <h2 className="text-sm font-bold tracking-tight text-slate-900 uppercase">
                    DAFTAR KETUNTASAN &amp; REMEDIAL BELAJAR SISWA
                  </h2>
                  <p className="text-xs font-semibold text-slate-800 uppercase mt-0.5">
                    {title} — {scopeLabel}
                  </p>
                  <p className="text-[10.5px] text-slate-600 mt-0.5">
                    Periode: {periodLabel} &bull; Kategori Filter: {statusFilterLabel} &bull; KKM: {kkm}
                  </p>
                </div>

                {/* Ringkasan Angka */}
                <div className="grid grid-cols-4 gap-2 mb-3 text-[10px]">
                  <div className="border border-slate-400 bg-slate-50 px-2.5 py-1.5 rounded">
                    <div className="text-slate-600 uppercase font-semibold">Total Data</div>
                    <div className="text-sm font-bold text-slate-900">{totals.total} Siswa</div>
                  </div>
                  <div className="border border-slate-400 bg-rose-50/70 px-2.5 py-1.5 rounded">
                    <div className="text-rose-800 uppercase font-semibold">Perlu Remedial</div>
                    <div className="text-sm font-bold text-rose-900">{totals.needs_remedial} Siswa</div>
                  </div>
                  <div className="border border-slate-400 bg-amber-50/70 px-2.5 py-1.5 rounded">
                    <div className="text-amber-800 uppercase font-semibold">Belum Dinilai</div>
                    <div className="text-sm font-bold text-amber-900">{totals.unassessed} Siswa</div>
                  </div>
                  <div className="border border-slate-400 bg-emerald-50/70 px-2.5 py-1.5 rounded">
                    <div className="text-emerald-800 uppercase font-semibold">Tuntas KKM</div>
                    <div className="text-sm font-bold text-emerald-900">{totals.completed} Siswa</div>
                  </div>
                </div>
              </>
            )}

            {/* Tabel Terkelompok Per Kelas & Mapel */}
            <div className="space-y-3">
              {page.sections.map((section) => (
                <div key={section.key} className="break-inside-avoid-page">
                  <div className="border border-b-0 border-slate-500 bg-slate-100 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                    <div className="font-bold text-slate-900">
                      {section.kelasNama} &mdash; {section.mapelNama}
                      {section.isContinuation ? ' (Lanjutan)' : ''}
                    </div>
                    <div className="text-slate-700 font-medium">
                      Pengajar: {section.namaGuru || 'Guru Pengajar'} &bull; KKM {section.kkm}
                    </div>
                  </div>

                  <table className="w-full border-collapse text-[9.5px]">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 font-bold">
                        <th className="border border-slate-500 px-1.5 py-1 text-center w-8">No</th>
                        <th className="border border-slate-500 px-2 py-1 text-left w-24">NIS</th>
                        <th className="border border-slate-500 px-2 py-1 text-left">Nama Siswa</th>
                        <th className="border border-slate-500 px-1.5 py-1 text-center w-14">Nilai</th>
                        <th className="border border-slate-500 px-1.5 py-1 text-center w-12">KKM</th>
                        <th className="border border-slate-500 px-2 py-1 text-center w-28">Status</th>
                        <th className="border border-slate-500 px-2 py-1 text-center w-24">Paraf / Ket.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {section.items.map((item, idx) => (
                        <tr key={`${section.key}-${item.id}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                          <td className="border border-slate-500 px-1.5 py-0.5 text-center">
                            {section.startIndex + idx + 1}
                          </td>
                          <td className="border border-slate-500 px-2 py-0.5 font-mono text-[9px]">
                            {item.nis || '-'}
                          </td>
                          <td className="border border-slate-500 px-2 py-0.5 font-semibold text-slate-900">
                            {item.nama_siswa}
                          </td>
                          <td className="border border-slate-500 px-1.5 py-0.5 text-center font-bold">
                            {item.nilai_saat_ini !== null && item.nilai_saat_ini !== undefined
                              ? item.nilai_saat_ini
                              : 'Kosong'}
                          </td>
                          <td className="border border-slate-500 px-1.5 py-0.5 text-center">
                            {section.kkm}
                          </td>
                          <td className="border border-slate-500 px-2 py-0.5 text-center font-semibold">
                            {getStatusLabel(item.status)}
                          </td>
                          <td className="border border-slate-500 px-2 py-0.5 text-center text-slate-400">
                            &nbsp;
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>

            {/* Blok Tanda Tangan Resmi */}
            {page.showSignatures && (
              <div className="mt-5 pt-2 break-inside-avoid">
                {roleMode === 'walas' ? (
                  <UniversalDocumentSignatures
                    layout="dual_walas_kepsek"
                    tahunPelajaranId={tahunPelajaranId}
                    semesterId={semesterId}
                    kelasId={effectiveKelasId}
                    showTitimangsa={true}
                    spacingHeightMm={18}
                  />
                ) : (
                  <UniversalDocumentSignatures
                    layout="dual_custom"
                    tahunPelajaranId={tahunPelajaranId}
                    semesterId={semesterId}
                    showTitimangsa={true}
                    spacingHeightMm={18}
                    signerLeft={signers.wakaKurikulum}
                    overrideSignerLeft={{
                      headerPrefix: 'Mengetahui,',
                      roleTitle: signers.wakaKurikulum.roleTitle || 'Wakasek Bidang Kurikulum',
                    }}
                    signerRight={{
                      roleTitle: 'Guru Mata Pelajaran',
                      personName: uniqueTeacherName || 'Guru Mata Pelajaran',
                      isAssigned: Boolean(uniqueTeacherName),
                    }}
                    overrideSignerRight={{
                      headerPrefix: 'Dibuat oleh,',
                      roleTitle: 'Guru Mata Pelajaran',
                    }}
                  />
                )}
              </div>
            )}
          </PrintDocumentSheet>
        ))}
      </div>
    </UniversalDocumentModal>
  );
};

export default RadarRemedialPrintModal;
