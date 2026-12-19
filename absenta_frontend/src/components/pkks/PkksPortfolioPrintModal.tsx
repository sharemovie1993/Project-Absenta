import React, { useRef, useState } from 'react';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  formatNip,
} from '@/components/ui/PrintHeader';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import { useJenjang } from '@/hooks/useJenjang';
import {
  getPkksJenjangTerminology,
  PKKS_BUKTI_KATEGORI_LABELS,
  PKKS_D3_INDICATORS,
} from '@/constants/pkksD3Indicators';
import type { PkksLiveRadar, PkksSiklusData } from '@/api/pkks.api';
import { toast } from 'react-hot-toast';

export interface PkksPortfolioPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  siklus: PkksSiklusData;
  liveRadar: PkksLiveRadar;
}

function fmtDate(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const PkksPortfolioPrintModal: React.FC<PkksPortfolioPrintModalProps> = ({
  isOpen,
  onClose,
  siklus,
  liveRadar,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const { jenjang } = useJenjang();
  const term = getPkksJenjangTerminology(jenjang);

  if (!isOpen) return null;

  const indikator = PKKS_D3_INDICATORS.find((d) => d.kode === siklus.sub_indikator_d3) || PKKS_D3_INDICATORS[0];
  const targetPerilaku = Array.isArray(siklus.target_perilaku) ? siklus.target_perilaku : [];
  const kompetensiList = Array.isArray(siklus.rencana_kompetensi) ? siklus.rencana_kompetensi : [];
  const berakhlakList = Array.isArray(siklus.perilaku_berakhlak) ? siklus.perilaku_berakhlak : [];
  const buktiList = Array.isArray(siklus.BuktiDukung) ? siklus.BuktiDukung : [];
  const visitasiList = Array.isArray(siklus.CatatanVisitasi) ? siklus.CatatanVisitasi : [];

  const handleDownloadPdf = async () => {
    if (!sheetRef.current) return;
    setExporting(true);
    try {
      await downloadPrintSheetsAsPdf({
        containerEl: sheetRef.current,
        fileName: `Portofolio_${term.code}_${siklus.TahunPelajaran?.tahun || 'Aktif'}_${siklus.Semester?.nama_semester || ''}.pdf`,
        orientation: 'portrait',
      });
      toast.success(`Portofolio PDF ${term.code} berhasil diunduh!`);
    } catch {
      toast.error('Gagal mengekspor dokumen PDF.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Portofolio ${term.fullName}`}
      subtitle={siklus.judul_periode}
      orientation="portrait"
      allowOrientationToggle={false}
      onPrint={() => window.print()}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={exporting ? 'Mengekspor PDF...' : 'Unduh PDF'}
      size="5xl"
    >
      <div ref={sheetRef} className="flex flex-col items-center gap-6 py-4 print:py-0 print:gap-0">
        {/* LEMBAR 1: IDENTITAS, FOKUS INDIKATOR D3, & RADAR AKUNTABILITAS */}
        <PrintDocumentSheet
          orientation="portrait"
          className="bg-white text-black font-sans shadow-xl print:shadow-none"
          style={{ letterSpacing: 'normal' }}
        >
          <div className="w-full h-full flex flex-col justify-between text-[9.5pt]">
            <div className="space-y-3">
              <PrintHeader variant="portrait" className="mb-1" />
              <div className="text-center">
                <h1 className="text-[11.5pt] font-bold uppercase underline underline-offset-4">
                  PORTOFOLIO {term.fullName.toUpperCase()}
                </h1>
                <p className="text-[8.5pt] text-slate-700 mt-1">
                  {siklus.judul_periode} • Status Siklus:{' '}
              <strong>
                {siklus.status_siklus === 'BASELINE'
                  ? 'PERSIAPAN'
                  : siklus.status_siklus === 'MIDLINE'
                    ? 'PELAKSANAAN'
                    : siklus.status_siklus === 'ENDLINE'
                      ? 'REFLEKSI'
                      : siklus.status_siklus === 'PENILAIAN_SELESAI'
                        ? 'PENILAIAN'
                        : siklus.status_siklus}
              </strong>
                </p>
              </div>

              {/* A. Identitas Pejabat & Tim Kinerja */}
              <div>
                <div className="text-[9pt] font-bold uppercase mb-1">A. Identitas Pejabat &amp; Tim Kinerja</div>
                <table className="w-full border-collapse border border-black text-[8.5pt]">
                  <tbody>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold w-44 bg-slate-50">{term.kepalaTitle}</td>
                      <td className="border border-black px-2 py-1">
                        <strong>{siklus.kepsek_nama || '-'}</strong>
                        {formatNip(siklus.kepsek_nip) ? ` (${formatNip(siklus.kepsek_nip)})` : ''}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold bg-slate-50">Pengawas / Tim Kinerja</td>
                      <td className="border border-black px-2 py-1">
                        <strong>{siklus.pengawas_nama || '-'}</strong>
                        {formatNip(siklus.pengawas_nip) ? ` (${formatNip(siklus.pengawas_nip)})` : ''}
                        {siklus.pengawas_jabatan ? ` — ${siklus.pengawas_jabatan}` : ''}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold bg-slate-50">Pejabat Penilai Kinerja</td>
                      <td className="border border-black px-2 py-1">
                        <strong>{siklus.pejabat_penilai_nama || '-'}</strong>
                        {formatNip(siklus.pejabat_penilai_nip) ? ` (${formatNip(siklus.pejabat_penilai_nip)})` : ''}
                        {siklus.pejabat_penilai_jabatan ? ` — ${siklus.pejabat_penilai_jabatan}` : ''}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* B. Perencanaan Praktik Kinerja (Rapor Pendidikan D3) */}
              <div>
                <div className="text-[9pt] font-bold uppercase mb-1">
                  B. Pilihan Indikator Praktik Kinerja (Rapor Pendidikan D3: Kepemimpinan Pembelajaran)
                </div>
                <div className="border border-black p-2.5 space-y-1.5 text-[8.5pt]">
                  <div>
                    <span className="font-bold">{indikator.kode.replace('_', '.')} — {indikator.judul}</span>
                    <p className="text-slate-700 mt-0.5">{indikator.deskripsi}</p>
                  </div>
                  {targetPerilaku.length > 0 && (
                    <div className="pt-1 border-t border-slate-300">
                      <div className="font-semibold mb-1">Fokus Perilaku Prioritas:</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {targetPerilaku?.map((tp) => (
                          <li key={tp.id}>
                            [{tp.target_terpenuhi ? 'TERPENUHI' : 'PROSES'}] {tp.teks}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* C. Ringkasan Data Akuntabilitas Satuan Pendidikan (SSOT Absenta) */}
              <div>
                <div className="text-[9pt] font-bold uppercase mb-1">
                  C. Ringkasan Data Akuntabilitas Satuan Pendidikan (Live Sistem Absenta)
                </div>
                <table className="w-full border-collapse border border-black text-[8.5pt]">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-center">
                      <th className="border border-black px-2 py-1 text-left">Aspek Akuntabilitas</th>
                      <th className="border border-black px-2 py-1 text-left">Capaian Terukur Sistem</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold">Kurikulum (KOSP)</td>
                      <td className="border border-black px-2 py-1">
                        {liveRadar.kosp.tersedia ? 'Tersedia di KOSP Builder' : 'Belum dilengkapi'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold">Kehadiran Guru &amp; KBM</td>
                      <td className="border border-black px-2 py-1">
                        {liveRadar.kehadiran_guru.total_guru} guru • {liveRadar.kehadiran_guru.total_sesi_kbm} sesi KBM •{' '}
                        {liveRadar.kehadiran_guru.persen_kehadiran !== null
                          ? `${liveRadar.kehadiran_guru.persen_kehadiran}% hadir/tepat waktu`
                          : 'Belum ada catatan'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold">Supervisi Akademik</td>
                      <td className="border border-black px-2 py-1">
                        {liveRadar.supervisi.selesai}/{liveRadar.supervisi.total_jadwal} supervisi selesai
                        {liveRadar.supervisi.rata_nilai !== null ? ` • Rata-rata nilai ${liveRadar.supervisi.rata_nilai}` : ''}
                        {' '}• {liveRadar.supervisi.total_perangkat_ajar} perangkat ajar
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold">Rapat &amp; Komunitas Belajar</td>
                      <td className="border border-black px-2 py-1">
                        {liveRadar.rapat_kombel.total_rapat} agenda ({liveRadar.rapat_kombel.selesai} selesai, {liveRadar.rapat_kombel.dengan_notulen} ber-notulen)
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold">PPID &amp; Persuratan</td>
                      <td className="border border-black px-2 py-1">
                        {liveRadar.ppid_persuratan.total_ppid_published} dokumen DIP terpublikasi • {liveRadar.ppid_persuratan.total_surat_keluar} surat keluar
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-1 font-semibold">Refleksi Warga Sekolah</td>
                      <td className="border border-black px-2 py-1">
                        {liveRadar.refleksi_warga.total_saran_masuk} masukan ({liveRadar.refleksi_warga.selesai_ditindaklanjuti} tuntas)
                        {liveRadar.refleksi_warga.midline?.indeks_rata_rata
                          ? ` • Indeks Pelaksanaan: ${liveRadar.refleksi_warga.midline.indeks_rata_rata}/5`
                          : ''}
                        {liveRadar.refleksi_warga.endline?.indeks_rata_rata
                          ? ` • Indeks Refleksi: ${liveRadar.refleksi_warga.endline.indeks_rata_rata}/5`
                          : ''}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div className="text-[7.5pt] text-slate-500 text-right">Halaman 1 dari 3</div>
          </div>
        </PrintDocumentSheet>

        {/* LEMBAR 2: SIKLUS BASELINE - MIDLINE - ENDLINE & PENGEMBANGAN KOMPETENSI */}
        <PrintDocumentSheet
          orientation="portrait"
          className="bg-white text-black font-sans shadow-xl print:shadow-none"
          style={{ letterSpacing: 'normal' }}
        >
          <div className="w-full h-full flex flex-col justify-between text-[9pt]">
            <div className="space-y-3">
              <div className="text-[9.5pt] font-bold uppercase border-b border-black pb-1">
                D. Rekam Jejak Siklus Peningkatan Kinerja (Persiapan – Pelaksanaan – Refleksi)
              </div>

              <table className="w-full border-collapse border border-black text-[8.2pt]">
                <thead>
                  <tr className="bg-slate-100 font-bold">
                    <th className="border border-black px-2 py-1 w-32 text-left">Tahap Siklus</th>
                    <th className="border border-black px-2 py-1 w-24 text-center">Tanggal &amp; Status</th>
                    <th className="border border-black px-2 py-1 text-left">Ringkasan Diskusi, Tindak Lanjut &amp; Refleksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold align-top">1. Persiapan</td>
                    <td className="border border-black px-2 py-1.5 text-center align-top">
                      <div>{fmtDate(siklus.baseline_tanggal)}</div>
                      <div className="font-bold mt-0.5">{siklus.baseline_status}</div>
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top space-y-1">
                      <div><strong>Fokus Diskusi:</strong> {siklus.baseline_fokus_diskusi || '-'}</div>
                      <div><strong>Catatan Observasi:</strong> {siklus.baseline_catatan_observasi || '-'}</div>
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold align-top">2. Pelaksanaan</td>
                    <td className="border border-black px-2 py-1.5 text-center align-top">
                      <div>{fmtDate(siklus.midline_tanggal)}</div>
                      <div className="font-bold mt-0.5">{siklus.midline_status}</div>
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top space-y-1">
                      <div><strong>Rencana Tindak Lanjut:</strong> {siklus.midline_rencana_tindak_lanjut || '-'}</div>
                      <div><strong>Pelaksanaan:</strong> {siklus.midline_pelaksanaan_catatan || '-'}</div>
                      {liveRadar.refleksi_warga.midline && (
                        <div>
                          <strong>Survei Refleksi:</strong> {liveRadar.refleksi_warga.midline.total_responden} responden
                          {liveRadar.refleksi_warga.midline.indeks_rata_rata
                            ? ` (Indeks ${liveRadar.refleksi_warga.midline.indeks_rata_rata}/5.00)`
                            : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black px-2 py-1.5 font-bold align-top">3. Refleksi</td>
                    <td className="border border-black px-2 py-1.5 text-center align-top">
                      <div>{fmtDate(siklus.endline_tanggal)}</div>
                      <div className="font-bold mt-0.5">{siklus.endline_status}</div>
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top space-y-1">
                      <div><strong>Refleksi Capaian:</strong> {siklus.endline_refleksi_capaian || '-'}</div>
                      <div><strong>Tantangan:</strong> {siklus.endline_tantangan || '-'}</div>
                      <div><strong>Rencana Berkelanjutan:</strong> {siklus.endline_rencana_berkelanjutan || '-'}</div>
                      {liveRadar.refleksi_warga.endline && (
                        <div>
                          <strong>Survei Refleksi:</strong> {liveRadar.refleksi_warga.endline.total_responden} responden
                          {liveRadar.refleksi_warga.endline.indeks_rata_rata
                            ? ` (Indeks ${liveRadar.refleksi_warga.endline.indeks_rata_rata}/5.00)`
                            : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="text-[9.5pt] font-bold uppercase border-b border-black pb-1 pt-1">
                E. Pengembangan Kompetensi &amp; Perilaku Kerja (BerAKHLAK)
              </div>
              {kompetensiList.length > 0 ? (
                <table className="w-full border-collapse border border-black text-[8pt]">
                  <thead>
                    <tr className="bg-slate-100 font-bold">
                      <th className="border border-black px-2 py-1 w-8 text-center">No</th>
                      <th className="border border-black px-2 py-1 text-left">Rencana / Kegiatan Pengembangan Kompetensi</th>
                      <th className="border border-black px-2 py-1 w-16 text-center">Poin/JP</th>
                      <th className="border border-black px-2 py-1 w-20 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kompetensiList?.map((k, idx) => (
                      <tr key={k.id}>
                        <td className="border border-black px-2 py-1 text-center">{idx + 1}</td>
                        <td className="border border-black px-2 py-1">{k.kegiatan}</td>
                        <td className="border border-black px-2 py-1 text-center">{k.poin_jam}</td>
                        <td className="border border-black px-2 py-1 text-center font-bold">{k.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-[8pt] text-slate-600 italic">Belum ada item pengembangan kompetensi yang dicatat.</p>
              )}

              {berakhlakList.length > 0 && (
                <table className="w-full border-collapse border border-black text-[7.8pt]">
                  <thead>
                    <tr className="bg-slate-100 font-bold">
                      <th className="border border-black px-2 py-1 w-36 text-left">Aspek BerAKHLAK</th>
                      <th className="border border-black px-2 py-1 text-left">Perwujudan &amp; Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {berakhlakList?.map((b) => (
                      <tr key={b.kode}>
                        <td className="border border-black px-2 py-1 font-semibold">{b.aspek}</td>
                        <td className="border border-black px-2 py-1">
                          <div>{b.perwujudan}</div>
                          {b.catatan && <div className="text-slate-700 mt-0.5"><em>Catatan: {b.catatan}</em></div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="text-[7.5pt] text-slate-500 text-right">Halaman 2 dari 3</div>
          </div>
        </PrintDocumentSheet>

        {/* LEMBAR 3: DAFTAR BUKTI DUKUNG, HASIL PENILAIAN & PENGESAHAN */}
        <PrintDocumentSheet
          orientation="portrait"
          className="bg-white text-black font-sans shadow-xl print:shadow-none"
          style={{ letterSpacing: 'normal' }}
        >
          <div className="w-full h-full flex flex-col justify-between text-[9pt]">
            <div className="space-y-3">
              <div className="text-[9.5pt] font-bold uppercase border-b border-black pb-1">
                F. Katalog Dokumen Akuntabilitas &amp; Bukti Dukung PKKS
              </div>

              <table className="w-full border-collapse border border-black text-[8pt]">
                <thead>
                  <tr className="bg-slate-100 font-bold">
                    <th className="border border-black px-1.5 py-1 w-7 text-center">No</th>
                    <th className="border border-black px-2 py-1 w-36 text-left">Kategori</th>
                    <th className="border border-black px-2 py-1 text-left">Judul &amp; Ringkasan Bukti Dukung</th>
                    <th className="border border-black px-1.5 py-1 w-24 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {buktiList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="border border-black px-3 py-4 text-center text-slate-500">
                        Belum ada dokumen bukti dukung yang ditambahkan.
                      </td>
                    </tr>
                  ) : (
                    buktiList.slice(0, 14)?.map((b, idx) => (
                      <tr key={b.id}>
                        <td className="border border-black px-1.5 py-1 text-center">{idx + 1}</td>
                        <td className="border border-black px-2 py-1 font-semibold">
                          {PKKS_BUKTI_KATEGORI_LABELS[b.kategori] || b.kategori}
                        </td>
                        <td className="border border-black px-2 py-1">
                          <div className="font-semibold">{b.judul}</div>
                          {b.deskripsi && <div className="text-[7.5pt] text-slate-600">{b.deskripsi}</div>}
                        </td>
                        <td className="border border-black px-1.5 py-1 text-center font-bold">{b.status_verifikasi}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              <div className="text-[9.5pt] font-bold uppercase border-b border-black pb-1 pt-1">
                G. Catatan Visitasi Pengawas &amp; Rekap Predikat Kinerja
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-[8.2pt]">
                <div className="border border-black p-1.5">
                  <div className="text-[7.5pt] text-slate-600">Rating Praktik Kinerja</div>
                  <div className="font-bold">{siklus.rating_praktik_kinerja || 'Belum ditetapkan'}</div>
                </div>
                <div className="border border-black p-1.5">
                  <div className="text-[7.5pt] text-slate-600">Rating Perilaku Kerja</div>
                  <div className="font-bold">{siklus.rating_perilaku_kerja || 'Belum ditetapkan'}</div>
                </div>
                <div className="border border-black p-1.5">
                  <div className="text-[7.5pt] text-slate-600">Predikat Kinerja</div>
                  <div className="font-bold">{siklus.predikat_kinerja || 'Belum ditetapkan'}</div>
                </div>
              </div>

              {visitasiList.length > 0 && (
                <div className="border border-black p-2 text-[8pt] space-y-1">
                  <div className="font-bold">Catatan Tim Kinerja / Pengawas Sekolah:</div>
                  {visitasiList.slice(0, 4)?.map((v) => (
                    <div key={v.id} className="border-t border-slate-300 pt-1">
                      <strong>{v.nama_pengawas}</strong> ({v.tahap}): {v.isi_catatan}
                      {v.rekomendasi ? ` — Rekomendasi: ${v.rekomendasi}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 space-y-2">
              <UniversalDocumentSignatures
                layout="dual_custom"
                tahunPelajaranId={siklus.tahun_pelajaran_id}
                semesterId={siklus.semester_id}
                signerLeft={{
                  roleTitle: siklus.pengawas_jabatan || 'Pengawas Sekolah / Tim Kinerja,',
                  personName: siklus.pengawas_nama || '........................................',
                  nip: siklus.pengawas_nip || undefined,
                  isAssigned: Boolean(siklus.pengawas_nama),
                }}
                overrideSignerRight={{
                  headerPrefix: 'Mengetahui / Yang Dinilai,',
                }}
              />
              <div className="text-[7.5pt] text-slate-500 text-right">Halaman 3 dari 3</div>
            </div>
          </div>
        </PrintDocumentSheet>
      </div>
    </UniversalDocumentModal>
  );
};
