import React, { useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, FileSpreadsheet } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
} from '@/components/ui/PrintHeader';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import {
  SNP_LABELS,
  SUMBER_DANA_LABELS,
  type PerencanaanWorkspaceResponse,
} from '@/api/perencanaan.api';

export interface PerencanaanSekolahPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: PerencanaanWorkspaceResponse;
  initialScope?: 'ALL' | 'RKJM' | 'RKT' | 'RKAS';
}

const formatRupiah = (val: number): string =>
  `Rp ${Math.round(val || 0).toLocaleString('id-ID')}`;

export const PerencanaanSekolahPrintModal: React.FC<PerencanaanSekolahPrintModalProps> = React.memo(
  ({ isOpen, onClose, workspace, initialScope = 'ALL' }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [scope, setScope] = useState<'ALL' | 'RKJM' | 'RKT' | 'RKAS'>(initialScope);
    const [showKop, setShowKop] = useState(true);
    const [showLogoDaerah, setShowLogoDaerah] = useState(true);
    const [showLogoSekolah, setShowLogoSekolah] = useState(true);
    const [isExporting, setIsExporting] = useState(false);

    const tpNama = workspace.tahun_pelajaran?.tahun || 'Aktif';
    const tpId = workspace.tahun_pelajaran?.id;

    const sheetsToRender = useMemo<Array<'RKJM' | 'RKT' | 'RKAS'>>(() => {
      if (scope === 'ALL') return ['RKJM', 'RKT', 'RKAS'];
      return [scope];
    }, [scope]);

    const handleDownloadPdf = async () => {
      const toastId = 'perencanaan-pdf-export';
      try {
        setIsExporting(true);
        toast.loading('Menyiapkan dokumen PDF Perencanaan Sekolah...', { id: toastId });
        await downloadPrintSheetsAsPdf({
          fileName: `Perencanaan_Sekolah_${scope}_TP_${tpNama}`,
          orientation: 'portrait',
          containerEl: containerRef.current,
          scale: 2,
          quality: 0.88,
        });
        toast.success('Dokumen PDF berhasil diunduh (True WYSIWYG)', { id: toastId });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal mengekspor PDF';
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

        <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[11px] font-bold">
          {(['ALL', 'RKJM', 'RKT', 'RKAS'] as const)?.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setScope(opt)}
              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                scope === opt
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {opt === 'ALL' ? 'Semua (3 Dokumen)' : opt}
            </button>
          ))}
        </div>
      </div>
    );

    return (
      <UniversalDocumentModal
        isOpen={isOpen}
        onClose={onClose}
        title={
          <span className="inline-flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
            <span>Dokumen Perencanaan Sekolah (RKJM / RKT / RKAS)</span>
          </span>
        }
        subtitle={`Tahun Pelajaran ${tpNama} • ${sheetsToRender.length} Lembar A4`}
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
        defaultWaFilename={`Perencanaan_Sekolah_${scope}_TP_${tpNama}.pdf`}
        defaultWaCaption={`Dokumen Perencanaan Sekolah (${scope}) TP ${tpNama}`}
      >
        <div ref={containerRef} className="space-y-6">
          {sheetsToRender?.map((docType, sheetIdx) => (
            <PrintDocumentSheet
              key={docType}
              orientation="portrait"
              pageNumber={sheetIdx + 1}
              totalPages={sheetsToRender.length}
              footerText={`Dokumen Resmi ${docType} Satuan Pendidikan — TP ${tpNama}`}
              style={{ letterSpacing: 'normal' }}
            >
              {showKop && (
                <PrintHeader
                  variant="portrait"
                  showLogoDaerah={showLogoDaerah}
                  showLogoSekolah={showLogoSekolah}
                  className="mb-3"
                />
              )}

              {docType === 'RKJM' && (
                <div className="space-y-3 text-black">
                  <div className="text-center">
                    <h2 className="text-sm font-black uppercase underline">
                      RENCANA KERJA JANGKA MENENGAH (RKJM) — 4 TAHUNAN
                    </h2>
                    <p className="text-[10.5px] font-bold mt-0.5">
                      BERBASIS 8 STANDAR NASIONAL PENDIDIKAN (SNP) &amp; RAPOR PENDIDIKAN (PBD)
                    </p>
                  </div>

                  <table className="w-full border-collapse text-[9.5px]">
                    <thead>
                      <tr className="bg-slate-100 text-center font-bold">
                        <th className="border border-black p-1 w-7">No</th>
                        <th className="border border-black p-1 w-24">SNP / PBD</th>
                        <th className="border border-black p-1 text-left">Program Strategis &amp; Sasaran</th>
                        <th className="border border-black p-1 w-20">Periode</th>
                        <th className="border border-black p-1 w-7">T1</th>
                        <th className="border border-black p-1 w-7">T2</th>
                        <th className="border border-black p-1 w-7">T3</th>
                        <th className="border border-black p-1 w-7">T4</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.rkjm.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="border border-black p-4 text-center italic text-slate-500">
                            Belum ada program RKJM tercatat.
                          </td>
                        </tr>
                      ) : (
                        workspace.rkjm?.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="border border-black p-1 text-center">{idx + 1}</td>
                            <td className="border border-black p-1">
                              <div className="font-bold">{SNP_LABELS[item.kode_snp] || item.kode_snp}</div>
                              {item.indikator_pbd && <div className="text-[8.5px]">PBD: {item.indikator_pbd}</div>}
                            </td>
                            <td className="border border-black p-1">
                              <div className="font-bold">{item.nama_program}</div>
                              {item.sasaran && <div className="text-[8.5px] text-slate-700">{item.sasaran}</div>}
                            </td>
                            <td className="border border-black p-1 text-center">
                              {item.periode_mulai}–{item.periode_selesai}
                            </td>
                            <td className="border border-black p-1 text-center font-bold">{item.target_tahun_1 ? '✓' : '-'}</td>
                            <td className="border border-black p-1 text-center font-bold">{item.target_tahun_2 ? '✓' : '-'}</td>
                            <td className="border border-black p-1 text-center font-bold">{item.target_tahun_3 ? '✓' : '-'}</td>
                            <td className="border border-black p-1 text-center font-bold">{item.target_tahun_4 ? '✓' : '-'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {docType === 'RKT' && (
                <div className="space-y-3 text-black">
                  <div className="text-center">
                    <h2 className="text-sm font-black uppercase underline">
                      RENCANA KERJA TAHUNAN (RKT) SATUAN PENDIDIKAN
                    </h2>
                    <p className="text-[10.5px] font-bold mt-0.5">TAHUN PELAJARAN {tpNama}</p>
                  </div>

                  <table className="w-full border-collapse text-[9.5px]">
                    <thead>
                      <tr className="bg-slate-100 text-center font-bold">
                        <th className="border border-black p-1 w-7">No</th>
                        <th className="border border-black p-1 w-24">SNP / PBD</th>
                        <th className="border border-black p-1 text-left">Kegiatan Tahunan &amp; Indikator</th>
                        <th className="border border-black p-1 w-24">Penanggung Jawab</th>
                        <th className="border border-black p-1 w-20">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.rkt.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="border border-black p-4 text-center italic text-slate-500">
                            Belum ada kegiatan RKT tercatat pada TP {tpNama}.
                          </td>
                        </tr>
                      ) : (
                        workspace.rkt?.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="border border-black p-1 text-center">{idx + 1}</td>
                            <td className="border border-black p-1">
                              <div className="font-bold">{SNP_LABELS[item.kode_snp] || item.kode_snp}</div>
                              {item.indikator_pbd && <div className="text-[8.5px]">PBD: {item.indikator_pbd}</div>}
                            </td>
                            <td className="border border-black p-1">
                              <div className="font-bold">{item.nama_kegiatan}</div>
                              {item.indikator_keberhasilan && (
                                <div className="text-[8.5px] text-slate-700">
                                  Indikator: {item.indikator_keberhasilan}
                                </div>
                              )}
                            </td>
                            <td className="border border-black p-1 text-center">{item.penanggung_jawab || '-'}</td>
                            <td className="border border-black p-1 text-center font-bold">{item.status}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {docType === 'RKAS' && (
                <div className="space-y-3 text-black">
                  <div className="text-center">
                    <h2 className="text-sm font-black uppercase underline">
                      RENCANA KEGIATAN DAN ANGGARAN SEKOLAH (RKAS)
                    </h2>
                    <p className="text-[10.5px] font-bold mt-0.5">TAHUN PELAJARAN {tpNama}</p>
                  </div>

                  <table className="w-full border-collapse text-[9px]">
                    <thead>
                      <tr className="bg-slate-100 text-center font-bold">
                        <th className="border border-black p-1 w-6">No</th>
                        <th className="border border-black p-1 text-left">Uraian Komponen &amp; Kegiatan RKT</th>
                        <th className="border border-black p-1 w-20">Sumber Dana</th>
                        <th className="border border-black p-1 w-16">Vol / Sat</th>
                        <th className="border border-black p-1 w-24 text-right">Harga Satuan</th>
                        <th className="border border-black p-1 w-24 text-right">Total Anggaran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.rkas.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="border border-black p-4 text-center italic text-slate-500">
                            Belum ada rincian anggaran RKAS pada TP {tpNama}.
                          </td>
                        </tr>
                      ) : (
                        workspace.rkas?.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="border border-black p-1 text-center">{idx + 1}</td>
                            <td className="border border-black p-1">
                              <div className="font-bold">{item.uraian}</div>
                              {item.RktKegiatan?.nama_kegiatan && (
                                <div className="text-[8px] text-slate-600">
                                  RKT: {item.RktKegiatan.nama_kegiatan}
                                </div>
                              )}
                            </td>
                            <td className="border border-black p-1 text-center">
                              {SUMBER_DANA_LABELS[item.sumber_dana] || item.sumber_dana}
                            </td>
                            <td className="border border-black p-1 text-center">
                              {item.volume} {item.satuan}
                            </td>
                            <td className="border border-black p-1 text-right font-mono">
                              {formatRupiah(item.harga_satuan)}
                            </td>
                            <td className="border border-black p-1 text-right font-mono font-bold">
                              {formatRupiah(item.total_anggaran)}
                            </td>
                          </tr>
                        ))
                      )}
                      {workspace.rkas.length > 0 && (
                        <tr className="bg-slate-100 font-black">
                          <td colSpan={5} className="border border-black p-1.5 text-right uppercase">
                            Total Anggaran RKAS
                          </td>
                          <td className="border border-black p-1.5 text-right font-mono">
                            {formatRupiah(workspace.summary.total_anggaran)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-6 break-inside-avoid">
                <UniversalDocumentSignatures
                  layout="dual_unit_kepsek"
                  tahunPelajaranId={tpId}
                  overrideSignerLeft={{
                    roleTitle: docType === 'RKAS' ? 'Bendahara / Koordinator TU' : 'Wakasek Bidang Kurikulum',
                  }}
                  spacingHeightMm={16}
                />
              </div>
            </PrintDocumentSheet>
          ))}
        </div>
      </UniversalDocumentModal>
    );
  }
);

PerencanaanSekolahPrintModal.displayName = 'PerencanaanSekolahPrintModal';
export default PerencanaanSekolahPrintModal;
