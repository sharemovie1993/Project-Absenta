import React, { useMemo, useRef, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { useAuthStore } from '@/store/authStore';
import type { BkSnbpCandidate, BkSnbpConfig, MultiJenjangEligibilityPolicy } from '@/api/bpbkSnbp.api';

export interface SnbpSkPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidates: BkSnbpCandidate[];
  policy?: MultiJenjangEligibilityPolicy | null;
  config?: BkSnbpConfig | null;
  tahunPelajaran?: string | null;
}

const FIRST_PAGE_ROWS = 22;
const NEXT_PAGE_ROWS = 32;

export const SnbpSkPrintModal: React.FC<SnbpSkPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  candidates,
  policy,
  config,
  tahunPelajaran,
}) => {
  const sheetsContainerRef = useRef<HTMLDivElement>(null);
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const headerData = usePrintHeaderData();
  const user = useAuthStore((s) => s.user);

  const eligibleRows = useMemo(
    () => candidates.filter((c) => c.status === 'ELIGIBLE'),
    [candidates]
  );

  // Pecah baris ke halaman A4 agar bersih tanpa cutoff (Anti-Cutoff Guard)
  const pages = useMemo(() => {
    if (eligibleRows.length === 0) return [[] as BkSnbpCandidate[]];
    const chunks: BkSnbpCandidate[][] = [];
    chunks.push(eligibleRows.slice(0, FIRST_PAGE_ROWS));
    let cursor = FIRST_PAGE_ROWS;
    while (cursor < eligibleRows.length) {
      chunks.push(eligibleRows.slice(cursor, cursor + NEXT_PAGE_ROWS));
      cursor += NEXT_PAGE_ROWS;
    }
    return chunks;
  }, [eligibleRows]);

  const handleDownloadPdf = useCallback(async () => {
    if (!sheetsContainerRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const sheetNodes = Array.from(
        sheetsContainerRef.current.querySelectorAll('.print-sheet')
      ) as HTMLElement[];
      if (sheetNodes.length === 0) throw new Error('Lembar SK tidak ditemukan.');

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < sheetNodes.length; i++) {
        if (i > 0) pdf.addPage();
        const canvas = await html2canvas(sheetNodes[i], {
          scale: 2.2,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          logging: false,
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.94);
        const imgH = (canvas.height * pageW) / canvas.width;
        pdf.addImage(imgData, 'JPEG', 0, 0, pageW, Math.min(pageH, imgH));
      }

      const tpSafe = String(tahunPelajaran || 'Aktif').replace(/[^a-zA-Z0-9_-]+/g, '-');
      pdf.save(`SK_Siswa_Eligible_${policy?.jenjang || 'SMK'}_${tpSafe}.pdf`);
      toast.success(`PDF SK Eligible (${eligibleRows.length} siswa) berhasil diunduh.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengekspor PDF SK Eligible.';
      toast.error(msg);
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [isDownloadingPdf, tahunPelajaran, policy?.jenjang, eligibleRows.length]);

  if (!isOpen) return null;

  const kota = headerData.tenantInfo?.city || headerData.sekolah?.kota || 'Purwakarta';
  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const yearNow = new Date().getFullYear();
  const isSmpMode = policy?.mode === 'SPMB_LANJUTAN';
  const docTitle = isSmpMode
    ? 'SURAT KEPUTUSAN PENETAPAN SISWA JALUR PRESTASI'
    : 'SURAT KEPUTUSAN PENETAPAN SISWA ELIGIBLE SNBP';
  const nomorSk = `421.5 / ___ / ${isSmpMode ? 'SPMB' : 'SNBP'} / ${yearNow}`;

  const koordinatorNama =
    (user as { guru_profile?: { nama_guru?: string }; full_name?: string; name?: string } | null)?.guru_profile?.nama_guru ||
    (user as { full_name?: string; name?: string } | null)?.full_name ||
    (user as { name?: string } | null)?.name ||
    'Koordinator Bimbingan & Konseling';
  const koordinatorNip =
    (user as { guru_profile?: { nip?: string } } | null)?.guru_profile?.nip || '';

  const effectiveQuotaPct =
    Number(config?.kuota_persen || 0) + Number(config?.bonus_erapor_persen || 0);

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Pratinjau ${isSmpMode ? 'SK Jalur Prestasi' : 'SK Siswa Eligible SNBP'}`}
      subtitle={`${eligibleRows.length} Siswa Eligible • Tahun Pelajaran ${tahunPelajaran || 'Aktif'} • ${pages.length} Halaman A4`}
      orientation="portrait"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      onDownloadPdf={handleDownloadPdf}
      isDownloadingPdf={isDownloadingPdf}
    >
      <div ref={sheetsContainerRef} className="space-y-6">
        {pages?.map((pageRows, pageIdx) => {
          const isFirst = pageIdx === 0;
          const isLast = pageIdx === pages.length - 1;
          const startNo = isFirst ? 1 : FIRST_PAGE_ROWS + (pageIdx - 1) * NEXT_PAGE_ROWS + 1;

          return (
            <PrintDocumentSheet
              key={`sk-snbp-page-${pageIdx}`}
              orientation="portrait"
              pageNumber={pageIdx + 1}
              totalPages={pages.length}
              footerText={`${docTitle} • TP ${tahunPelajaran || '-'} • Hal. ${pageIdx + 1}/${pages.length}`}
              className="bg-white text-black font-serif"
              style={{ padding: '12mm 14mm 14mm 14mm' }}
            >
              {isFirst && (
                <>
                  <PrintHeader
                    showLogoDaerah={showLogoDaerah}
                    showLogoSekolah={showLogoSekolah}
                    headerData={headerData}
                  />

                  <div className="text-center mt-[3mm] mb-[4mm]">
                    <h1 className="text-[11.5pt] font-bold uppercase tracking-wide underline underline-offset-4 text-black">
                      {docTitle}
                    </h1>
                    <div className="text-[9.5pt] text-black mt-[0.8mm]">
                      Nomor: {nomorSk}
                    </div>
                    <div className="text-[9pt] text-black mt-[1mm]">
                      Tahun Pelajaran <strong>{tahunPelajaran || '-'}</strong> • Akreditasi{' '}
                      <strong>{config?.akreditasi || '-'}</strong> (Kuota{' '}
                      <strong>{effectiveQuotaPct}%</strong>) • Total Eligible:{' '}
                      <strong>{eligibleRows.length} Siswa</strong>
                    </div>
                  </div>
                </>
              )}

              {!isFirst && (
                <div className="text-[9pt] font-bold text-black mb-[2.5mm] pb-[1mm] border-b border-black flex items-center justify-between">
                  <span>Lanjutan {docTitle}</span>
                  <span>TP {tahunPelajaran || '-'}</span>
                </div>
              )}

              <table className="w-full border-collapse border border-black text-[8.5pt] leading-[1.35] text-black">
                <thead>
                  <tr className="bg-slate-100 border-b border-black font-bold text-center">
                    <th className="border-r border-black py-[1.4mm] px-[1.5mm] w-[8mm]">No</th>
                    <th className="border-r border-black py-[1.4mm] px-[1.5mm] w-[12mm]">Rank</th>
                    <th className="border-r border-black py-[1.4mm] px-[2mm] w-[24mm]">NISN</th>
                    <th className="border-r border-black py-[1.4mm] px-[2mm] text-left">Nama Peserta Didik</th>
                    <th className="border-r border-black py-[1.4mm] px-[1.5mm] w-[20mm]">Kelas</th>
                    <th className="border-r border-black py-[1.4mm] px-[1.5mm] w-[18mm]">Jurusan</th>
                    <th className="border-r border-black py-[1.4mm] px-[1.5mm] w-[14mm]">Rata²</th>
                    <th className="py-[1.4mm] px-[2mm] text-left w-[42mm]">Target PTN / Prodi 1</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-[6mm] text-center italic">
                        Belum ada siswa berstatus ELIGIBLE.
                      </td>
                    </tr>
                  ) : (
                    pageRows?.map((c, idx) => (
                      <tr key={c.id} className="border-b border-black">
                        <td className="border-r border-black py-[1.1mm] px-[1.5mm] text-center">
                          {startNo + idx}
                        </td>
                        <td className="border-r border-black py-[1.1mm] px-[1.5mm] text-center font-bold">
                          #{c.peringkat_jurusan}
                        </td>
                        <td className="border-r border-black py-[1.1mm] px-[2mm] font-mono text-[8pt]">
                          {c.Siswa?.nisn || '-'}
                        </td>
                        <td className="border-r border-black py-[1.1mm] px-[2mm] font-bold uppercase">
                          {c.Siswa?.nama_siswa || '-'}
                        </td>
                        <td className="border-r border-black py-[1.1mm] px-[1.5mm] text-center">
                          {c.Kelas?.nama_kelas || '-'}
                        </td>
                        <td className="border-r border-black py-[1.1mm] px-[1.5mm] text-center">
                          {c.Jurusan?.singkatan || c.Jurusan?.kode || c.Jurusan?.nama || 'Umum'}
                        </td>
                        <td className="border-r border-black py-[1.1mm] px-[1.5mm] text-center font-bold font-mono">
                          {c.rata_rata_akhir.toFixed(2)}
                        </td>
                        <td className="py-[1.1mm] px-[2mm]">
                          {c.ptn_pilihan_1
                            ? `${c.ptn_pilihan_1}${c.prodi_pilihan_1 ? ` — ${c.prodi_pilihan_1}` : ''}`
                            : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {isLast && (
                <div className="mt-[6mm]">
                  <UniversalDocumentSignatures
                    layout="dual_custom"
                    titimangsaCity={kota}
                    titimangsaDate={todayStr}
                    overrideSignerLeft={{
                      headerPrefix: 'Mengetahui / Menetapkan,',
                      roleTitle: 'Kepala Sekolah',
                    }}
                    overrideSignerRight={{
                      headerPrefix: `${kota}, ${todayStr}`,
                      roleTitle: 'Koordinator Bimbingan & Konseling',
                      personName: koordinatorNama,
                      nip: koordinatorNip,
                    }}
                    spacingHeightMm={17}
                    fontFamilyClass="font-serif"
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

SnbpSkPrintModal.displayName = 'SnbpSkPrintModal';
export default SnbpSkPrintModal;
