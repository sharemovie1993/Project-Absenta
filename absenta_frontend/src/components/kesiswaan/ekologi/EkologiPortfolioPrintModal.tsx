import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';
import {
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentModal,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import {
  EKOLOGI_SAMPAH_LABELS,
  ekologiApi,
  type EkologiJenisSampah,
} from '@/api/kesiswaan/ekologi.api';

interface EkologiPortfolioPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  jurusanId?: string;
  kelasLabel?: string;
}

export const EkologiPortfolioPrintModal: React.FC<EkologiPortfolioPrintModalProps> = ({
  isOpen,
  onClose,
  tahunPelajaranId,
  semesterId,
  kelasId,
  jurusanId,
  kelasLabel,
}) => {
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const { tenantInfo, rawSekolah } = usePrintHeaderData();
  const kepsekNama =
    (rawSekolah as any)?.kepala_sekolah ||
    (rawSekolah as any)?.nama_kepala_sekolah ||
    (tenantInfo as any)?.nama_kepsek ||
    'Kepala Sekolah';
  const kepsekNip =
    (rawSekolah as any)?.nip_kepala || (rawSekolah as any)?.nip_kepala_sekolah || '';
  const kotaSekolah =
    (rawSekolah as any)?.kota || (rawSekolah as any)?.kabupaten || 'Bandung';
  const tanggalCetak = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ['ekologi-portfolio-report', tahunPelajaranId, semesterId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.getPortfolioReport({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
    enabled: isOpen,
  });

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    const toastId = toast.loading('Menyusun PDF Portofolio Ekologi & Adiwiyata...');
    try {
      const sheetElements = document.querySelectorAll('.print-sheet');
      if (!sheetElements || sheetElements.length === 0) {
        window.print();
        toast.dismiss(toastId);
        return;
      }

      const isLandscape = orientation === 'landscape';
      const pdf = new jsPDF({
        orientation: isLandscape ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pdfWidth = isLandscape ? 297 : 210;
      const pdfHeight = isLandscape ? 210 : 297;

      for (let i = 0; i < sheetElements.length; i++) {
        if (i > 0) pdf.addPage('a4', isLandscape ? 'landscape' : 'portrait');
        const canvas = await html2canvas(sheetElements[i] as HTMLElement, {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          logging: false,
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.9);
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
      }

      const safeScope = (kelasLabel || 'Sekolah').replace(/[^a-zA-Z0-9]/g, '_');
      pdf.save(`Portofolio_Ekologi_Adiwiyata_${safeScope}.pdf`);
      toast.success('PDF Portofolio Ekologi berhasil diunduh.', { id: toastId });
    } catch (err) {
      console.error('[EkologiPortfolioPrintModal]', err);
      toast.error('Gagal mengunduh PDF, membuka dialog cetak browser...', { id: toastId });
      window.print();
    } finally {
      setIsExporting(false);
    }
  };

  const kpi = report?.overview?.kpi;
  const breakdownPrlh = report?.overview?.breakdown_prlh || [];
  const breakdownSampah = report?.overview?.breakdown_sampah || [];
  const leaderboard = report?.overview?.leaderboard_green_class || [];
  const config = report?.config;

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Cetak Portofolio & Evaluasi Diri Adiwiyata (GPBLHS)"
      subtitle={`Ringkasan Capaian 6 Aspek PRLH & Gapura Panca Waluya${kelasLabel ? ` — ${kelasLabel}` : ''}`}
      orientation={orientation}
      allowOrientationToggle={true}
      onOrientationChange={setOrientation}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      allowLogoToggles={true}
      onPrint={handleBrowserPrint}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExporting ? 'Memproses...' : 'Unduh PDF'}
      printButtonText="Cetak Dokumen"
      size="5xl"
    >
      <PrintDocumentSheet
        orientation={orientation}
        pageNumber={1}
        totalPages={1}
        footerText="Portofolio Program Ekologi & Adiwiyata (PermenLHK P.52/P.53 Tahun 2019) — Absenta Digital"
      >
        <PrintHeader
          variant={orientation}
          tenantInfo={tenantInfo}
          showLogoDaerah={showLogoDaerah}
          showLogoSekolah={showLogoSekolah}
          className="mb-2 pb-1.5"
        />

        <div className="text-center my-2 space-y-0.5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-black">
            LAPORAN PORTOFOLIO EKOLOGI &amp; ADIWIYATA (GPBLHS)
          </h3>
          <p className="text-[10.5px] font-semibold text-slate-700">
            Periode {report?.nama_semester || 'Semester Aktif'} — Tahun Pelajaran{' '}
            {report?.tahun_pelajaran || '-'} {kelasLabel ? `• Ruang Lingkup: ${kelasLabel}` : '• Tingkat Sekolah'}
          </p>
        </div>

        {/* Metadata SK & Koordinator */}
        <div className="border border-black/80 rounded-xs px-2.5 py-1.5 my-2 text-[9.5px] bg-slate-50/70 flex flex-wrap justify-between gap-2">
          <div>
            <span className="font-semibold text-slate-600">Nomor SK Tim Adiwiyata: </span>
            <span className="font-bold text-black">{config?.sk_tim_nomor || '(Belum diisi)'}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-600">Koordinator Ekologi: </span>
            <span className="font-bold text-black">{report?.koordinator_nama || 'Koordinator Ekologi'}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-600">Kader Aktif: </span>
            <span className="font-bold text-black">
              {kpi?.total_kader ?? 0} / {kpi?.total_siswa_aktif ?? 0} ({kpi?.rasio_kader_persen ?? 0}%)
            </span>
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-500">Memuat data portofolio ekologi...</div>
        ) : (
          <div className="space-y-3 text-[10px] text-black">
            {/* 4 KPI Strip */}
            <div className="grid grid-cols-4 gap-2">
              <div className="border border-black/80 p-2 rounded-xs">
                <div className="text-[8.5px] uppercase text-slate-600 font-bold">Rasio Kader Adiwiyata</div>
                <div className="text-sm font-bold">{kpi?.rasio_kader_persen ?? 0}%</div>
                <div className="text-[8.5px] text-slate-600">{kpi?.total_kader ?? 0} siswa tergabung</div>
              </div>
              <div className="border border-black/80 p-2 rounded-xs">
                <div className="text-[8.5px] uppercase text-slate-600 font-bold">Total Bank Sampah 3R</div>
                <div className="text-sm font-bold">{kpi?.total_sampah_kg ?? 0} kg</div>
                <div className="text-[8.5px] text-slate-600">
                  Rp {(kpi?.total_nilai_sampah_rp ?? 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="border border-black/80 p-2 rounded-xs">
                <div className="text-[8.5px] uppercase text-slate-600 font-bold">Pohon &amp; Kebun Asuh</div>
                <div className="text-sm font-bold">
                  {kpi?.tanaman_sehat ?? 0} / {kpi?.total_tanaman ?? 0} sehat
                </div>
                <div className="text-[8.5px] text-slate-600">{kpi?.total_zona_aktif ?? 0} zona hijau</div>
              </div>
              <div className="border border-black/80 p-2 rounded-xs">
                <div className="text-[8.5px] uppercase text-slate-600 font-bold">Skor Kebersihan Zona</div>
                <div className="text-sm font-bold">{kpi?.rata_skor_zona ?? 0} / 100</div>
                <div className="text-[8.5px] text-slate-600">{kpi?.total_aksi_verified ?? 0} aksi PRLH sah</div>
              </div>
            </div>

            {/* Tabel 6 Aspek PRLH & Bank Sampah */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <h4 className="font-bold uppercase text-[9.5px] mb-1">A. Rekapitulasi 6 Aspek PRLH (PermenLHK)</h4>
                <table className="w-full border border-black border-collapse text-[9px]">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-black px-1.5 py-1 text-left">Aspek PRLH</th>
                      <th className="border border-black px-1.5 py-1 text-right">Aksi Sah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownPrlh.map((item: any) => (
                      <tr key={item.aspek}>
                        <td className="border border-black px-1.5 py-1">{item.label}</td>
                        <td className="border border-black px-1.5 py-1 text-right font-mono font-bold">
                          {item.jumlah_aksi}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 className="font-bold uppercase text-[9.5px] mb-1">B. Komposisi Timbulan Sampah 3R</h4>
                <table className="w-full border border-black border-collapse text-[9px]">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-black px-1.5 py-1 text-left">Jenis Sampah</th>
                      <th className="border border-black px-1.5 py-1 text-right">Berat (kg)</th>
                      <th className="border border-black px-1.5 py-1 text-right">Transaksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownSampah.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="border border-black px-1.5 py-2 text-center text-slate-500 italic">
                          Belum ada setoran bank sampah tercatat.
                        </td>
                      </tr>
                    ) : (
                      breakdownSampah.map((s: any) => (
                        <tr key={s.jenis_sampah}>
                          <td className="border border-black px-1.5 py-1">
                            {EKOLOGI_SAMPAH_LABELS[s.jenis_sampah as EkologiJenisSampah] || s.jenis_sampah}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-right font-mono font-bold">
                            {s.berat_kg}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-right font-mono">
                            {s.jumlah_transaksi}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabel Green Class Top 10 */}
            <div>
              <h4 className="font-bold uppercase text-[9.5px] mb-1">
                C. Rekapitulasi Peringkat Green Class &amp; Inspeksi Zona (Top 10)
              </h4>
              <table className="w-full border border-black border-collapse text-[9px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-black px-1.5 py-1 text-center w-8">No</th>
                    <th className="border border-black px-1.5 py-1 text-left">Kelas / Zona</th>
                    <th className="border border-black px-1.5 py-1 text-center">Inspeksi</th>
                    <th className="border border-black px-1.5 py-1 text-center">Kebersihan</th>
                    <th className="border border-black px-1.5 py-1 text-center">Sanitasi</th>
                    <th className="border border-black px-1.5 py-1 text-center">Air</th>
                    <th className="border border-black px-1.5 py-1 text-center">Energi</th>
                    <th className="border border-black px-1.5 py-1 text-right">Skor Total</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="border border-black px-1.5 py-2 text-center text-slate-500 italic">
                        Belum ada hasil inspeksi zona pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    leaderboard.slice(0, 10).map((row: any, idx: number) => (
                      <tr key={row.key}>
                        <td className="border border-black px-1.5 py-1 text-center">{idx + 1}</td>
                        <td className="border border-black px-1.5 py-1 font-semibold">{row.label}</td>
                        <td className="border border-black px-1.5 py-1 text-center font-mono">{row.total_inspeksi}</td>
                        <td className="border border-black px-1.5 py-1 text-center font-mono">{row.rata_kebersihan}</td>
                        <td className="border border-black px-1.5 py-1 text-center font-mono">{row.rata_sanitasi}</td>
                        <td className="border border-black px-1.5 py-1 text-center font-mono">{row.rata_air}</td>
                        <td className="border border-black px-1.5 py-1 text-center font-mono">{row.rata_energi}</td>
                        <td className="border border-black px-1.5 py-1 text-right font-mono font-bold">
                          {row.rata_skor}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Tanda Tangan Resmi */}
            <div className="pt-2 page-break-inside-avoid">
              <UniversalDocumentSignatures
                layout="tri_party_row"
                titimangsaCity={kotaSekolah}
                titimangsaDate={tanggalCetak}
                overrideSignerLeft={{
                  roleTitle: 'Mengetahui,\nKetua Kader Adiwiyata',
                  personName: report?.kaders?.[0]?.Siswa?.nama_siswa || '( ........................................ )',
                }}
                overrideSignerCenter={{
                  roleTitle: 'Mengesahkan,\nKepala Sekolah',
                  personName: kepsekNama,
                  nip: kepsekNip,
                }}
                overrideSignerRight={{
                  roleTitle: 'Koordinator Ekologi & Adiwiyata,',
                  personName: report?.koordinator_nama || 'Koordinator Ekologi',
                }}
                fontFamilyClass="font-serif"
                spacingHeightMm={14}
              />
            </div>
          </div>
        )}
      </PrintDocumentSheet>
    </UniversalDocumentModal>
  );
};
