import React, { useRef, useState } from 'react';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
} from '@/components/ui/PrintHeader';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import type { SaranMasukItem, SaranStatsData } from '@/api/saran.api';
import { toast } from 'react-hot-toast';
import { formatSaranJawabanValue } from './saranCbtBuilderHelper';

export interface SaranPkksPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: SaranStatsData | null;
  items: SaranMasukItem[];
  kotakLabel?: string;
}

function chunkItems<T>(arr: T[], size: number): T[][] {
  if (arr.length === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export const SaranPkksPrintModal: React.FC<SaranPkksPrintModalProps> = ({
  isOpen,
  onClose,
  stats,
  items,
  kotakLabel = 'Semua Kotak Saran',
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  if (!isOpen) return null;

  const pages = chunkItems(items, 16);
  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const handleDownloadPdf = async () => {
    if (!sheetRef.current) return;
    setExporting(true);
    try {
      await downloadPrintSheetsAsPdf({
        containerEl: sheetRef.current,
        fileName: `Laporan_Kotak_Saran_PKKS_${new Date().toISOString().slice(0, 10)}.pdf`,
        orientation: 'portrait',
      });
      toast.success('Laporan PDF PKKS berhasil diunduh!');
    } catch {
      toast.error('Gagal mengekspor laporan PDF.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Laporan Akuntabilitas Kotak Saran Digital (PKKS)"
      subtitle={`${kotakLabel} • ${items.length} entri`}
      orientation="portrait"
      allowOrientationToggle={false}
      onPrint={() => window.print()}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={exporting ? 'Mengekspor PDF...' : 'Unduh PDF'}
      size="5xl"
    >
      <div ref={sheetRef} className="flex flex-col items-center gap-6 py-4 print:py-0 print:gap-0">
        {pages?.map((pageItems, pIdx) => {
          const isFirst = pIdx === 0;
          const isLast = pIdx === pages.length - 1;
          return (
            <PrintDocumentSheet
              key={`saran-pkks-page-${pIdx}`}
              orientation="portrait"
              className="bg-white text-black font-sans shadow-xl print:shadow-none"
              style={{ letterSpacing: 'normal' }}
            >
              <div className="w-full h-full flex flex-col justify-between text-[9.5pt]">
                <div>
                  {isFirst && (
                    <>
                      <PrintHeader variant="portrait" className="mb-2" />
                      <div className="text-center mb-3">
                        <h1 className="text-[12pt] font-bold uppercase tracking-wide underline underline-offset-4">
                          LAPORAN REKAPITULASI &amp; TINDAK LANJUT KOTAK SARAN DIGITAL
                        </h1>
                        <p className="text-[9pt] text-slate-700 mt-1">
                          Dokumen Pendukung Penilaian Kinerja Kepala Sekolah (PKKS) • Cakupan: {kotakLabel} • Per {todayStr}
                        </p>
                      </div>

                      {stats && (
                        <div className="grid grid-cols-4 gap-2 mb-3 text-center">
                          <div className="border border-black p-1.5">
                            <div className="text-[8pt] text-slate-600">Total Saran Masuk</div>
                            <div className="text-[12pt] font-bold">{stats.total}</div>
                          </div>
                          <div className="border border-black p-1.5">
                            <div className="text-[8pt] text-slate-600">Selesai Ditindaklanjuti</div>
                            <div className="text-[12pt] font-bold">{stats.selesai}</div>
                          </div>
                          <div className="border border-black p-1.5">
                            <div className="text-[8pt] text-slate-600">Persentase Tuntas</div>
                            <div className="text-[12pt] font-bold">{stats.persen_selesai}%</div>
                          </div>
                          <div className="border border-black p-1.5">
                            <div className="text-[8pt] text-slate-600">Rata-rata Respon / Skor</div>
                            <div className="text-[11pt] font-bold">
                              {stats.indeks_rata_rata !== null && stats.indeks_rata_rata !== undefined
                                ? `${stats.indeks_rata_rata}/5`
                                : stats.rata_rata_jam_tindak_lanjut !== null
                                  ? `${stats.rata_rata_jam_tindak_lanjut} jam`
                                  : '-'}
                            </div>
                          </div>
                        </div>
                      )}

                      {stats?.rata_rating_per_field && stats.rata_rating_per_field.length > 0 && (
                        <div className="mb-3">
                          <div className="text-[8.5pt] font-bold mb-1">
                            Rekap Indeks Refleksi Perilaku Warga Sekolah (Skala 1–5)
                          </div>
                          <table className="w-full border-collapse border border-black text-[8pt]">
                            <thead>
                              <tr className="bg-slate-100 font-bold text-center">
                                <th className="border border-black px-1.5 py-1 w-8">No</th>
                                <th className="border border-black px-2 py-1 text-left">Aspek / Fokus Perilaku</th>
                                <th className="border border-black px-1.5 py-1 w-24">Responden</th>
                                <th className="border border-black px-1.5 py-1 w-24">Rata-rata</th>
                              </tr>
                            </thead>
                            <tbody>
                              {stats.rata_rating_per_field?.map((rf, rfIdx) => (
                                <tr key={`${rf.key}-${rfIdx}`}>
                                  <td className="border border-black px-1.5 py-1 text-center">{rfIdx + 1}</td>
                                  <td className="border border-black px-2 py-1">{rf.label}</td>
                                  <td className="border border-black px-1.5 py-1 text-center">{rf.jumlah_responden}</td>
                                  <td className="border border-black px-1.5 py-1 text-center font-bold">{rf.rata_rata} / 5</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {stats?.distribusi_pilihan_per_field &&
                        stats.distribusi_pilihan_per_field.length > 0 && (
                          <div className="mb-3">
                            <div className="text-[8.5pt] font-bold mb-1">
                              Rekap Distribusi Jawaban Pilihan Kuesioner
                            </div>
                            <table className="w-full border-collapse border border-black text-[8pt]">
                              <thead>
                                <tr className="bg-slate-100 font-bold text-center">
                                  <th className="border border-black px-1.5 py-1 w-8">No</th>
                                  <th className="border border-black px-2 py-1 text-left">Pertanyaan</th>
                                  <th className="border border-black px-1.5 py-1 w-20">Responden</th>
                                  <th className="border border-black px-2 py-1 text-left">Sebaran Pilihan</th>
                                </tr>
                              </thead>
                              <tbody>
                                {stats.distribusi_pilihan_per_field?.map((cf, cfIdx) => (
                                  <tr key={`${cf.key}-${cfIdx}`}>
                                    <td className="border border-black px-1.5 py-1 text-center">{cfIdx + 1}</td>
                                    <td className="border border-black px-2 py-1">{cf.label}</td>
                                    <td className="border border-black px-1.5 py-1 text-center">
                                      {cf.jumlah_responden}
                                    </td>
                                    <td className="border border-black px-2 py-1">
                                      {cf.opsi
                                        ?.map((o) => `${o.nilai}: ${o.jumlah} (${o.persen}%)`)
                                        .join(' • ')}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                    </>
                  )}

                  <table className="w-full border-collapse border border-black text-[8.5pt]">
                    <thead>
                      <tr className="bg-slate-100 font-bold text-center">
                        <th className="border border-black px-1.5 py-1 w-8">No</th>
                        <th className="border border-black px-1.5 py-1 w-28">Tiket &amp; Tgl</th>
                        <th className="border border-black px-1.5 py-1 w-28">Kotak / Kategori</th>
                        <th className="border border-black px-1.5 py-1 w-24">Pengirim</th>
                        <th className="border border-black px-2 py-1">Ringkasan Saran</th>
                        <th className="border border-black px-1.5 py-1 w-20">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="border border-black px-3 py-6 text-center text-slate-500">
                            Belum ada data saran masuk pada filter ini.
                          </td>
                        </tr>
                      ) : (
                        pageItems?.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="border border-black px-1.5 py-1 text-center">
                              {pIdx * 16 + idx + 1}
                            </td>
                            <td className="border border-black px-1.5 py-1">
                              <div className="font-mono text-[7.5pt] font-bold">{item.kode_tiket}</div>
                              <div className="text-[7.5pt] text-slate-600">
                                {new Date(item.created_at).toLocaleDateString('id-ID')}
                              </div>
                            </td>
                            <td className="border border-black px-1.5 py-1">
                              <div className="font-semibold">{item.Kotak?.nama || '-'}</div>
                              <div className="text-[7.5pt] text-slate-600">{item.Kategori?.nama || '-'}</div>
                            </td>
                            <td className="border border-black px-1.5 py-1">
                              {item.is_anonim ? (
                                <span className="italic">Anonim ({item.tipe_pengirim})</span>
                              ) : (
                                <span>{item.nama_pengirim || item.tipe_pengirim}</span>
                              )}
                            </td>
                            <td className="border border-black px-2 py-1">
                              {item.judul && <div className="font-semibold">{item.judul}</div>}
                              {item.isi && item.isi !== '(lihat jawaban formulir)' && (
                                <div>
                                  {item.isi.slice(0, 140)}
                                  {item.isi.length > 140 ? '...' : ''}
                                </div>
                              )}
                              {item.jawaban && Object.keys(item.jawaban).length > 0 && (
                                <div className="text-[7.5pt] text-slate-700 mt-0.5">
                                  {Object.entries(item.jawaban)
                                    .slice(0, 4)
                                    ?.map(([k, v]) => {
                                      const lbl =
                                        item.Kotak?.form_schema?.find((f) => f.key === k)?.label || k;
                                      const shortLbl = lbl.length > 28 ? `${lbl.slice(0, 28)}…` : lbl;
                                      return `${shortLbl}: ${formatSaranJawabanValue(v)}`;
                                    })
                                    .join(' | ')}
                                </div>
                              )}
                            </td>
                            <td className="border border-black px-1.5 py-1 text-center font-bold">
                              {item.status}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {isLast && (
                  <div className="pt-4">
                    <UniversalDocumentSignatures layout="single_kepsek" />
                  </div>
                )}
              </div>
            </PrintDocumentSheet>
          );
        })}
      </div>
    </UniversalDocumentModal>
  );
};
