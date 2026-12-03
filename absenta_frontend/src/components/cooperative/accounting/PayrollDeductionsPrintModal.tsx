import React, { useMemo, useRef, useState } from 'react';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  UniversalDocumentSignatures,
} from '@/components/ui';
import { CoopDocumentKop } from '../shared/CoopDocumentKop';
import {
  CoopSignatureToggleBar,
  useCoopSignatureToggles,
  type CoopSignatureToggleItem,
} from '../shared/CoopSignatureToggleBar';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import { exportPrintSheetsToPdf } from '../../../utils/print/exportPrintSheetsToPdf';
import type { PayrollItem } from './types';
import toast from 'react-hot-toast';

const INDONESIAN_MONTHS = [
  'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
  'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER',
];

export interface PayrollDeductionsPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: PayrollItem[];
  month: number;
  year: number;
  savingCategories: Array<{ code: string; name: string }>;
  visibleColumns: Record<string, boolean>;
  showLoans: boolean;
  filterLabel?: string;
}

export const PayrollDeductionsPrintModal: React.FC<PayrollDeductionsPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  data,
  month,
  year,
  savingCategories,
  visibleColumns,
  showLoans,
  filterLabel,
}) => {
  const sheetContainerRef = useRef<HTMLDivElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const activeCats = useMemo(
    () => (savingCategories || []).filter((cat) => visibleColumns[cat.code]),
    [savingCategories, visibleColumns]
  );

  // Default ke landscape jika kolom simpanan + pinjaman cukup lebar agar angka tidak berdesakan
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(() =>
    activeCats.length + (showLoans ? 3 : 0) >= 6 ? 'landscape' : 'portrait'
  );

  const signers = useDocumentSigners();
  const signerToggles: CoopSignatureToggleItem[] = [
    { slot: 'left', label: 'Ketua Koperasi' },
    { slot: 'right', label: 'Bendahara Koperasi' },
    { slot: 'bottom', label: 'Kepala Sekolah', isKepsek: true },
  ];
  const { visibility: sigVis, toggle: toggleSig } = useCoopSignatureToggles(signerToggles);

  const monthName = INDONESIAN_MONTHS[month - 1] || 'JANUARI';
  const showSavings = activeCats.length > 0;
  const savingsColSpan = activeCats.length;

  const calculateItemTotal = (item: PayrollItem) => {
    let sum = 0;
    activeCats.forEach((cat) => {
      sum += Number(item.savings?.[cat.code] || 0);
    });
    if (showLoans) {
      sum += Number(item.loan?.pokok || 0) + Number(item.loan?.jasa || 0);
    }
    return sum;
  };

  const totals = useMemo(() => {
    const byCategory: Record<string, number> = {};
    activeCats.forEach((cat) => {
      byCategory[cat.code] = 0;
    });
    let loanPokok = 0;
    let loanJasa = 0;
    let grand = 0;

    (data || []).forEach((item) => {
      let rowSum = 0;
      activeCats.forEach((cat) => {
        const val = Number(item.savings?.[cat.code] || 0);
        byCategory[cat.code] += val;
        rowSum += val;
      });
      if (showLoans) {
        const p = Number(item.loan?.pokok || 0);
        const j = Number(item.loan?.jasa || 0);
        loanPokok += p;
        loanJasa += j;
        rowSum += p + j;
      }
      grand += rowSum;
    });

    return { byCategory, loanPokok, loanJasa, grand };
  }, [data, activeCats, showLoans]);

  // Paginasi cerdas agar setiap lembar A4 proporsional dan tanda tangan tidak terpotong
  const pages = useMemo(() => {
    const rows = data || [];
    const firstPageMax = orientation === 'landscape' ? 16 : 24;
    const nextPageMax = orientation === 'landscape' ? 22 : 34;
    const lastPageSignatureReserve = orientation === 'landscape' ? 9 : 12;

    if (rows.length === 0) {
      return [{ rows: [] as PayrollItem[], startIndex: 0, isLast: true, hasSignatures: true }];
    }

    const chunks: Array<{
      rows: PayrollItem[];
      startIndex: number;
      isLast: boolean;
      hasSignatures: boolean;
    }> = [];

    let cursor = 0;
    while (cursor < rows.length) {
      const limit = chunks.length === 0 ? firstPageMax : nextPageMax;
      const slice = rows.slice(cursor, cursor + limit);
      chunks.push({
        rows: slice,
        startIndex: cursor,
        isLast: false,
        hasSignatures: false,
      });
      cursor += limit;
    }

    const lastChunk = chunks[chunks.length - 1];
    lastChunk.isLast = true;
    const maxRowsWithSignature =
      chunks.length === 1
        ? Math.max(1, firstPageMax - lastPageSignatureReserve)
        : Math.max(1, nextPageMax - lastPageSignatureReserve);

    const anySigVisible = sigVis.left || sigVis.right || sigVis.bottom;
    if (!anySigVisible || lastChunk.rows.length <= maxRowsWithSignature) {
      lastChunk.hasSignatures = true;
    } else {
      // Tambahkan lembar khusus pengesahan jika halaman terakhir terlalu penuh
      chunks.push({
        rows: [],
        startIndex: rows.length,
        isLast: false,
        hasSignatures: true,
      });
    }

    return chunks;
  }, [data, orientation, sigVis.left, sigVis.right, sigVis.bottom]);

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    const container = sheetContainerRef.current;
    if (!container) {
      toast.error('Lembar dokumen belum siap untuk diekspor');
      return;
    }

    const sheets = container.querySelectorAll<HTMLElement>('.print-sheet');
    if (sheets.length === 0) {
      toast.error('Tidak ada lembar laporan untuk diekspor');
      return;
    }

    const fileName = `Laporan_Potongan_Gaji_Koperasi_${monthName}_${year}.pdf`;
    const toastId = toast.loading('Mempersiapkan PDF Laporan Potongan Gaji...');
    try {
      setIsExportingPdf(true);
      await exportPrintSheetsToPdf(container, fileName, orientation);
      toast.success('File PDF Laporan Potongan Gaji berhasil diunduh', { id: toastId });
    } catch (err) {
      console.error('[PayrollDeductionsPrintModal PDF Error]', err);
      toast.error('Gagal mengekspor PDF, silakan gunakan tombol Cetak Laporan', { id: toastId });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const totalColSpan = 2 + (showSavings ? savingsColSpan : 0) + (showLoans ? 3 : 0) + 1;
  const subtextParts = [
    `PERIODE BULAN ${monthName} ${year}`,
    filterLabel ? `Filter: ${filterLabel}` : null,
    '(Dinyatakan dalam Rupiah Indonesia - IDR)',
  ].filter(Boolean);

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Pratinjau Laporan Potongan Gaji — ${monthName} ${year}`}
      subtitle={`Standar Universal Document Printing • True WYSIWYG A4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'}`}
      orientation={orientation}
      allowOrientationToggle={true}
      onOrientationChange={setOrientation}
      allowLogoToggles={false}
      onPrint={handleBrowserPrint}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExportingPdf ? 'Memproses PDF...' : 'Unduh PDF (A4)'}
      printButtonText="Cetak Laporan"
      size="5xl"
      subHeader={<CoopSignatureToggleBar items={signerToggles} visibility={sigVis} onToggle={toggleSig} />}
    >
      <div ref={sheetContainerRef} className="space-y-6 flex flex-col items-center">
        {pages.map((page, pageIdx) => {
          const isSignatureOnlyPage = page.rows.length === 0 && !page.isLast && page.hasSignatures;
          return (
            <PrintDocumentSheet
              key={pageIdx}
              orientation={orientation}
              pageNumber={pageIdx + 1}
              totalPages={pages.length}
              footerText={`Daftar Potongan Gaji Koperasi • ${monthName} ${year}`}
              className="flex flex-col justify-between text-slate-900"
            >
              <div>
                {/* Kop Resmi Koperasi di halaman pertama; header ringkas di halaman lanjutan */}
                {pageIdx === 0 ? (
                  <CoopDocumentKop
                    subtitle="DAFTAR REKAPITULASI POTONGAN GAJI ANGGOTA"
                    subtext={subtextParts.join(' • ')}
                  />
                ) : (
                  <div className="mb-3 pb-1.5 border-b border-slate-300 flex items-center justify-between text-[9px] text-slate-600">
                    <span className="font-bold uppercase tracking-wider">
                      Lanjutan — Daftar Potongan Gaji Anggota ({monthName} {year})
                    </span>
                    <span>
                      Halaman {pageIdx + 1} dari {pages.length}
                    </span>
                  </div>
                )}

                {/* Tabel Potongan Gaji */}
                {!isSignatureOnlyPage && (
                  <table className="w-full border-collapse border border-black text-[9px] leading-tight font-sans text-black">
                    <thead>
                      <tr className="bg-slate-100 border-b border-black">
                        <th className="border border-black px-1.5 py-1.5 text-center font-bold w-8" rowSpan={2}>
                          NO
                        </th>
                        <th className="border border-black px-2 py-1.5 text-left font-bold" rowSpan={2}>
                          NAMA ANGGOTA
                        </th>
                        {showSavings && (
                          <th
                            className="border border-black px-1.5 py-1 text-center font-bold"
                            colSpan={savingsColSpan}
                          >
                            SIMPANAN
                          </th>
                        )}
                        {showLoans && (
                          <th className="border border-black px-1.5 py-1 text-center font-bold" colSpan={3}>
                            PINJAMAN KOPERASI
                          </th>
                        )}
                        <th className="border border-black px-2 py-1.5 text-right font-bold w-24" rowSpan={2}>
                          JUMLAH
                        </th>
                      </tr>
                      <tr className="bg-slate-50 border-b border-black">
                        {activeCats.map((cat) => (
                          <th
                            key={cat.code}
                            className="border border-black px-1 py-1 text-center font-bold uppercase w-20"
                          >
                            {cat.name.replace(/^Simpanan\s+/i, '').trim().toUpperCase()}
                          </th>
                        ))}
                        {showLoans && (
                          <>
                            <th className="border border-black px-1 py-1 text-center font-bold w-10">KE-</th>
                            <th className="border border-black px-1.5 py-1 text-right font-bold w-20">POKOK</th>
                            <th className="border border-black px-1.5 py-1 text-right font-bold w-18">JASA</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {page.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={totalColSpan}
                            className="border border-black p-6 text-center text-slate-500 font-semibold italic"
                          >
                            Tidak ada data potongan gaji untuk periode dan filter ini.
                          </td>
                        </tr>
                      ) : (
                        page.rows.map((item, idx) => (
                          <tr
                            key={`${item.memberNo || item.name}-${page.startIndex + idx}`}
                            className="border-b border-black"
                          >
                            <td className="border border-black px-1.5 py-1 text-center font-medium">
                              {page.startIndex + idx + 1}
                            </td>
                            <td className="border border-black px-2 py-1 text-left font-semibold uppercase">
                              {item.name}
                            </td>

                            {activeCats.map((cat) => {
                              const val = Number(item.savings?.[cat.code] || 0);
                              return (
                                <td key={cat.code} className="border border-black px-1.5 py-1 text-right font-mono">
                                  {val > 0 ? `Rp ${Math.round(val).toLocaleString('id-ID')}` : '-'}
                                </td>
                              );
                            })}

                            {showLoans && (
                              <>
                                <td className="border border-black px-1 py-1 text-center font-medium">
                                  {item.loan?.installmentNo || '-'}
                                </td>
                                <td className="border border-black px-1.5 py-1 text-right font-mono">
                                  {Number(item.loan?.pokok || 0) > 0
                                    ? `Rp ${Math.round(Number(item.loan.pokok)).toLocaleString('id-ID')}`
                                    : '-'}
                                </td>
                                <td className="border border-black px-1.5 py-1 text-right font-mono">
                                  {Number(item.loan?.jasa || 0) > 0
                                    ? `Rp ${Math.round(Number(item.loan.jasa)).toLocaleString('id-ID')}`
                                    : '-'}
                                </td>
                              </>
                            )}

                            <td className="border border-black px-2 py-1 text-right font-bold font-mono">
                              Rp {Math.round(calculateItemTotal(item)).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))
                      )}

                      {/* Baris TOTAL hanya di halaman terakhir data */}
                      {page.isLast && (
                        <tr className="bg-slate-100 font-bold border-t-2 border-black text-[9px]">
                          <td className="border border-black px-2 py-1.5 text-center uppercase" colSpan={2}>
                            JUMLAH TOTAL ({data.length} ANGGOTA)
                          </td>
                          {activeCats.map((cat) => {
                            const catTotal = totals.byCategory[cat.code] || 0;
                            return (
                              <td key={cat.code} className="border border-black px-1.5 py-1.5 text-right font-mono">
                                {catTotal > 0 ? `Rp ${Math.round(catTotal).toLocaleString('id-ID')}` : '-'}
                              </td>
                            );
                          })}
                          {showLoans && (
                            <>
                              <td className="border border-black px-1 py-1.5 text-center">-</td>
                              <td className="border border-black px-1.5 py-1.5 text-right font-mono">
                                {totals.loanPokok > 0
                                  ? `Rp ${Math.round(totals.loanPokok).toLocaleString('id-ID')}`
                                  : '-'}
                              </td>
                              <td className="border border-black px-1.5 py-1.5 text-right font-mono">
                                {totals.loanJasa > 0
                                  ? `Rp ${Math.round(totals.loanJasa).toLocaleString('id-ID')}`
                                  : '-'}
                              </td>
                            </>
                          )}
                          <td className="border border-black px-2 py-1.5 text-right font-black font-mono">
                            Rp {Math.round(totals.grand).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Blok Tanda Tangan Standar UniversalDocumentSignatures */}
              {page.hasSignatures && (sigVis.left || sigVis.right || sigVis.bottom) && (
                <div className="mt-6 pt-2 break-inside-avoid">
                  <UniversalDocumentSignatures
                    layout="triangle_2tier"
                    fontFamilyClass="font-sans"
                    spacingHeightMm={16}
                    signerLeft={signers.ketuaKoperasi}
                    signerRight={signers.bendaharaKoperasi}
                    signerBottom={signers.kepsek}
                    verifierLabel="Diperiksa & Disetujui,"
                    makerLabel="Disiapkan Oleh,"
                    notesOrApprovalLabel="Mengetahui / Menyetujui,"
                    showSignerLeft={sigVis.left}
                    showSignerRight={sigVis.right}
                    showSignerBottom={sigVis.bottom}
                  />
                </div>
              )}
            </PrintDocumentSheet>
          );
        })}
      </div>
    </UniversalDocumentModal>
  );
});

PayrollDeductionsPrintModal.displayName = 'PayrollDeductionsPrintModal';
