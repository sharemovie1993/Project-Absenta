import React, { useRef, useState } from 'react';
import { Eye, EyeOff, ReceiptText } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
} from '@/components/ui/PrintHeader';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import { SUMBER_DANA_LABELS, type BkuWorkspaceResponse } from '@/api/perencanaan.api';

export interface BkuPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  bku: BkuWorkspaceResponse;
  fundScopeLabel: string;
  signerPositionCode: 'BENDAHARA_BOS' | 'BENDAHARA_BOPD';
  triwulanFilter?: number;
  monthFilter?: number;
}

const BULAN_NAMES = [
  '',
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const formatRp = (v: number): string => Math.round(v || 0).toLocaleString('id-ID');

export const BkuPrintModal: React.FC<BkuPrintModalProps> = React.memo(
  ({
    isOpen,
    onClose,
    bku,
    fundScopeLabel,
    signerPositionCode,
    triwulanFilter,
    monthFilter,
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [showKop, setShowKop] = useState(true);
    const [showLogoDaerah, setShowLogoDaerah] = useState(true);
    const [showLogoSekolah, setShowLogoSekolah] = useState(true);
    const [isExporting, setIsExporting] = useState(false);

    const tpNama = bku.tahun_pelajaran?.tahun || 'Aktif';
    const tpId = bku.tahun_pelajaran?.id;
    const signers = useDocumentSigners({ tahunPelajaranId: tpId });

    const bendaharaRoleLabel =
      signerPositionCode === 'BENDAHARA_BOPD' ? 'Bendahara BOPD' : 'Bendahara BOS';
    const resolvedBendahara = signers.getByPositionCode(signerPositionCode, {
      fallbackTitle: bendaharaRoleLabel,
    });

    const monthLabel = monthFilter && BULAN_NAMES[monthFilter] ? `Bulan ${BULAN_NAMES[monthFilter]}` : '';
    const periodLabel = [
      monthLabel,
      triwulanFilter ? `Triwulan ${triwulanFilter}` : '',
    ]
      .filter(Boolean)
      .join(' • ') || 'Rekapitulasi Tahunan';

    const handleDownloadPdf = async () => {
      const toastId = 'bku-pdf-export';
      try {
        setIsExporting(true);
        toast.loading('Menyiapkan dokumen PDF Buku Kas Umum (BKU)...', { id: toastId });
        await downloadPrintSheetsAsPdf({
          fileName: `BKU_${fundScopeLabel}_TP_${tpNama}${monthFilter ? `_BLN${monthFilter}` : ''}${triwulanFilter ? `_TW${triwulanFilter}` : ''}`,
          orientation: 'landscape',
          containerEl: containerRef.current,
          scale: 2,
          quality: 0.88,
        });
        toast.success('Dokumen PDF BKU berhasil diunduh (True WYSIWYG)', { id: toastId });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal mengekspor PDF BKU';
        toast.error(msg, { id: toastId });
      } finally {
        setIsExporting(false);
      }
    };

    if (!isOpen) return null;

    const subHeaderControls = (
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-xs">
        <button
          type="button"
          onClick={() => setShowKop((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
            showKop
              ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          {showKop ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{showKop ? 'Kop Surat: Tampil' : 'Kop Surat: Disembunyikan'}</span>
        </button>

        <span className="text-[11px] font-semibold text-slate-500">
          Penandatangan: <strong>{bendaharaRoleLabel}</strong> &amp; <strong>Kepala Sekolah</strong>
        </span>
      </div>
    );

    return (
      <UniversalDocumentModal
        isOpen={isOpen}
        onClose={onClose}
        title={
          <span className="inline-flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-emerald-600" />
            <span>Buku Kas Umum (BKU) — {fundScopeLabel}</span>
          </span>
        }
        subtitle={`TP ${tpNama} • ${periodLabel}`}
        orientation="landscape"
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
        defaultWaFilename={`BKU_${fundScopeLabel}_TP_${tpNama}.pdf`}
        defaultWaCaption={`Laporan Buku Kas Umum (BKU) ${fundScopeLabel} TP ${tpNama}`}
      >
        <div ref={containerRef} className="space-y-6">
          <PrintDocumentSheet
            orientation="landscape"
            pageNumber={1}
            totalPages={1}
            footerText={`Buku Kas Umum (BKU) ${fundScopeLabel} — TP ${tpNama}`}
            style={{ letterSpacing: 'normal' }}
          >
            {showKop && (
              <PrintHeader
                variant="landscape"
                showLogoDaerah={showLogoDaerah}
                showLogoSekolah={showLogoSekolah}
                className="mb-3"
              />
            )}

            <div className="text-center mb-3 text-black">
              <h2 className="text-sm font-black uppercase underline">
                BUKU KAS UMUM (BKU) &amp; REALISASI ANGGARAN — {fundScopeLabel}
              </h2>
              <p className="text-[10.5px] font-bold mt-0.5 uppercase">
                TAHUN PELAJARAN {tpNama} • {periodLabel.toUpperCase()}
              </p>
            </div>

            <table className="w-full border-collapse text-[9px] text-black">
              <thead>
                <tr className="bg-slate-100 text-center font-bold">
                  <th className="border border-black p-1 w-7">No</th>
                  <th className="border border-black p-1 w-20">Tanggal</th>
                  <th className="border border-black p-1 w-24">No. Bukti</th>
                  <th className="border border-black p-1 text-left">Uraian Transaksi / Komponen RKAS</th>
                  <th className="border border-black p-1 w-20">Sumber</th>
                  <th className="border border-black p-1 w-24 text-right">Penerimaan (Rp)</th>
                  <th className="border border-black p-1 w-24 text-right">Pengeluaran (Rp)</th>
                  <th className="border border-black p-1 w-20 text-right">Pajak (Rp)</th>
                  <th className="border border-black p-1 w-24 text-right">Saldo (Rp)</th>
                </tr>
              </thead>
              <tbody>
                {bku.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="border border-black p-4 text-center italic text-slate-500">
                      Belum ada transaksi BKU tercatat pada periode ini.
                    </td>
                  </tr>
                ) : (
                  bku.transactions?.map((tx, idx) => {
                    const pajak = (tx.pajak_ppn || 0) + (tx.pajak_pph || 0);
                    return (
                      <tr key={tx.id}>
                        <td className="border border-black p-1 text-center">{idx + 1}</td>
                        <td className="border border-black p-1 text-center">
                          {new Date(tx.tanggal).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="border border-black p-1 text-center font-mono text-[8.5px]">
                          {tx.nomor_bukti || '-'}
                        </td>
                        <td className="border border-black p-1">
                          <div className="font-bold">{tx.uraian}</div>
                          {tx.RkasAnggaran?.uraian && (
                            <div className="text-[8px] text-slate-600">
                              RKAS: {tx.RkasAnggaran.uraian}
                            </div>
                          )}
                        </td>
                        <td className="border border-black p-1 text-center text-[8px]">
                          {SUMBER_DANA_LABELS[tx.sumber_dana] || tx.sumber_dana}
                        </td>
                        <td className="border border-black p-1 text-right font-mono">
                          {tx.jenis === 'PENERIMAAN' ? formatRp(tx.nominal) : '-'}
                        </td>
                        <td className="border border-black p-1 text-right font-mono">
                          {tx.jenis === 'PENGELUARAN' ? formatRp(tx.nominal) : '-'}
                        </td>
                        <td className="border border-black p-1 text-right font-mono">
                          {pajak > 0 ? formatRp(pajak) : '-'}
                        </td>
                        <td className="border border-black p-1 text-right font-mono font-bold">
                          {formatRp(tx.saldo_berjalan || 0)}
                        </td>
                      </tr>
                    );
                  })
                )}
                <tr className="bg-slate-100 font-black">
                  <td colSpan={5} className="border border-black p-1.5 text-right uppercase">
                    Jumlah / Saldo Akhir
                  </td>
                  <td className="border border-black p-1.5 text-right font-mono">
                    {formatRp(bku.summary.total_penerimaan)}
                  </td>
                  <td className="border border-black p-1.5 text-right font-mono">
                    {formatRp(bku.summary.total_pengeluaran)}
                  </td>
                  <td className="border border-black p-1.5 text-right font-mono">
                    {formatRp(bku.summary.total_pajak_ppn + bku.summary.total_pajak_pph)}
                  </td>
                  <td className="border border-black p-1.5 text-right font-mono">
                    {formatRp(bku.summary.saldo_akhir)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Ringkasan Penutupan Kas (Berita Acara Pemeriksaan Kas) */}
            <div className="mt-3 grid grid-cols-2 gap-3 text-[8.5px] text-black break-inside-avoid">
              <div className="border border-black p-2">
                <div className="font-black uppercase border-b border-black pb-0.5 mb-1">
                  Penutupan Kas &amp; Pemeriksaan Saldo
                </div>
                <div className="flex justify-between">
                  <span>Saldo Rekening Bank:</span>
                  <span className="font-mono font-bold">Rp {formatRp(bku.summary.saldo_bank || 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Saldo Kas Tunai (Brankas):</span>
                  <span className="font-mono font-bold">Rp {formatRp(bku.summary.saldo_tunai || 0)}</span>
                </div>
                <div className="flex justify-between border-t border-black/40 mt-1 pt-0.5 font-black">
                  <span>Total Saldo Buku Kas Umum:</span>
                  <span className="font-mono">Rp {formatRp(bku.summary.saldo_akhir)}</span>
                </div>
              </div>
              <div className="border border-black p-2">
                <div className="font-black uppercase border-b border-black pb-0.5 mb-1">
                  Rekapitulasi Kewajiban Pajak (PPN / PPh)
                </div>
                <div className="flex justify-between">
                  <span>Total PPN &amp; PPh Dipungut:</span>
                  <span className="font-mono font-bold">
                    Rp {formatRp(bku.summary.total_pajak_ppn + bku.summary.total_pajak_pph)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Sudah Disetor (Ber-NTPN):</span>
                  <span className="font-mono font-bold">Rp {formatRp(bku.summary.pajak_tersetor || 0)}</span>
                </div>
                <div className="flex justify-between border-t border-black/40 mt-1 pt-0.5 font-black">
                  <span>Sisa Belum Disetor:</span>
                  <span className="font-mono">Rp {formatRp(bku.summary.pajak_belum_setor || 0)}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 break-inside-avoid">
              <UniversalDocumentSignatures
                layout="dual_unit_kepsek"
                tahunPelajaranId={tpId}
                overrideSignerLeft={{
                  roleTitle: bendaharaRoleLabel,
                  personName: resolvedBendahara.personName,
                  nip: resolvedBendahara.nip,
                }}
                spacingHeightMm={14}
              />
            </div>
          </PrintDocumentSheet>
        </div>
      </UniversalDocumentModal>
    );
  }
);

BkuPrintModal.displayName = 'BkuPrintModal';
export default BkuPrintModal;
