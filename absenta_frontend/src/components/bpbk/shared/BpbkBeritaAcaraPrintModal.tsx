import React, { useRef, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { useAuthStore } from '@/store/authStore';

export type BpbkBeritaAcaraType =
  | 'PEMANGGILAN'
  | 'HOME_VISIT'
  | 'KONSELING'
  | 'KASUS'
  | 'RUJUKAN';

export interface BpbkBeritaAcaraData {
  type: BpbkBeritaAcaraType;
  nomorDokumen?: string;
  tanggal: string; // ISO or YYYY-MM-DD
  siswaNama: string;
  siswaNis?: string | null;
  siswaKelas?: string | null;
  orangTuaNama?: string | null;
  judulRingkas?: string | null;
  statusLabel?: string | null;
  waktu?: string | null;
  tempat?: string | null;
  tujuanRujukan?: string | null;
  tipeLayanan?: string | null;
  kategori?: string | null;
  alasanAtauMasalah: string;
  hasilAtauSolusi?: string | null;
  guruBkNama?: string | null;
  guruBkNip?: string | null;
}

export interface BpbkBeritaAcaraPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: BpbkBeritaAcaraData | null;
}

const DOC_META: Record<
  BpbkBeritaAcaraType,
  { title: string; heading: string; leftSignerRole: string; leftSignerPrefix: string; filenamePrefix: string }
> = {
  PEMANGGILAN: {
    title: 'Pratinjau Berita Acara Pertemuan Orang Tua',
    heading: 'BERITA ACARA PERTEMUAN ORANG TUA / WALI SISWA',
    leftSignerRole: 'Orang Tua / Wali Siswa',
    leftSignerPrefix: 'Pihak Orang Tua / Wali,',
    filenamePrefix: 'Berita_Acara_Panggilan_Ortu',
  },
  HOME_VISIT: {
    title: 'Pratinjau Berita Acara Kunjungan Rumah (Home Visit)',
    heading: 'BERITA ACARA KUNJUNGAN RUMAH (HOME VISIT)',
    leftSignerRole: 'Orang Tua / Wali Siswa',
    leftSignerPrefix: 'Pihak Keluarga / Orang Tua,',
    filenamePrefix: 'Berita_Acara_Home_Visit',
  },
  KONSELING: {
    title: 'Pratinjau Berita Acara Layanan Konseling BK',
    heading: 'BERITA ACARA PELAKSANAAN LAYANAN KONSELING',
    leftSignerRole: 'Peserta Didik / Konseli',
    leftSignerPrefix: 'Konseli / Peserta Didik,',
    filenamePrefix: 'Berita_Acara_Konseling',
  },
  KASUS: {
    title: 'Pratinjau Berita Acara Penanganan Kasus Siswa',
    heading: 'BERITA ACARA PENANGANAN & PEMBINAAN KASUS SISWA',
    leftSignerRole: 'Orang Tua / Wali / Siswa',
    leftSignerPrefix: 'Yang Bersangkutan / Wali,',
    filenamePrefix: 'Berita_Acara_Kasus_BK',
  },
  RUJUKAN: {
    title: 'Pratinjau Berita Acara / Surat Rujukan Kasus BK',
    heading: 'BERITA ACARA & SURAT RUJUKAN ALIH TANGAN KASUS',
    leftSignerRole: 'Orang Tua / Wali Siswa',
    leftSignerPrefix: 'Menyetujui Orang Tua / Wali,',
    filenamePrefix: 'Berita_Acara_Rujukan_BK',
  },
};

function formatIndoLongDate(raw?: string | null): string {
  if (!raw) {
    return new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatTitimangsaDate(raw?: string | null): string {
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  }
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

export const BpbkBeritaAcaraPrintModal: React.FC<BpbkBeritaAcaraPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  data,
}) => {
  const sheetWrapperRef = useRef<HTMLDivElement>(null);
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const headerData = usePrintHeaderData();
  const user = useAuthStore((s) => s.user);

  const handleDownloadPdf = useCallback(async () => {
    if (!data || !sheetWrapperRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const sheetEl = sheetWrapperRef.current.querySelector('.print-sheet') as HTMLElement | null;
      if (!sheetEl) throw new Error('Elemen lembar dokumen tidak ditemukan.');

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);

      const canvas = await html2canvas(sheetEl, {
        scale: 2.5,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgH = (canvas.height * pageW) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, Math.min(pageH, imgH));

      const meta = DOC_META[data.type];
      const safeName = (data.siswaNama || 'Siswa').replace(/[^a-zA-Z0-9_-]+/g, '_');
      pdf.save(`${meta.filenamePrefix}_${safeName}.pdf`);
      toast.success('PDF Berita Acara berhasil diunduh (True WYSIWYG).');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengekspor PDF Berita Acara.';
      toast.error(msg);
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [data, isDownloadingPdf]);

  if (!isOpen || !data) return null;

  const meta = DOC_META[data.type];
  const kota = headerData.tenantInfo?.city || headerData.sekolah?.kota || 'Purwakarta';
  const titimangsaDate = formatTitimangsaDate(data.tanggal);
  const hariTanggalStr = formatIndoLongDate(data.tanggal);
  const yearNow = new Date(data.tanggal || Date.now()).getFullYear() || new Date().getFullYear();
  const nomorResmi =
    data.nomorDokumen ||
    `421.5 / ${data.siswaNis || '___'} / BPBK-${data.type.slice(0, 3)} / ${yearNow}`;

  const guruBkNama =
    data.guruBkNama ||
    (user as { guru_profile?: { nama_guru?: string }; full_name?: string; name?: string } | null)?.guru_profile?.nama_guru ||
    (user as { full_name?: string; name?: string } | null)?.full_name ||
    (user as { name?: string } | null)?.name ||
    'Guru Bimbingan & Konseling';
  const guruBkNip =
    data.guruBkNip ||
    (user as { guru_profile?: { nip?: string } } | null)?.guru_profile?.nip ||
    '';

  const leftSignerName =
    data.type === 'KONSELING'
      ? data.siswaNama
      : data.orangTuaNama || '......................................................';

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={meta.title}
      subtitle={`${data.siswaNama}${data.siswaKelas ? ` • ${data.siswaKelas}` : ''} • ${titimangsaDate}`}
      orientation="portrait"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      onDownloadPdf={handleDownloadPdf}
      isDownloadingPdf={isDownloadingPdf}
    >
      <div ref={sheetWrapperRef}>
        <PrintDocumentSheet
          orientation="portrait"
          pageNumber={1}
          totalPages={1}
          footerText={`Dokumen Resmi Layanan BP/BK • ${nomorResmi}`}
          className="bg-white text-black font-serif"
          style={{ padding: '14mm 16mm 14mm 16mm' }}
        >
          {/* 1. Kop Resmi Dinas & Sekolah */}
          <PrintHeader
            showLogoDaerah={showLogoDaerah}
            showLogoSekolah={showLogoSekolah}
            headerData={headerData}
          />

          {/* 2. Judul & Nomor Berita Acara */}
          <div className="text-center mt-[4mm] mb-[5mm]">
            <h1 className="text-[12pt] font-bold uppercase tracking-wide underline underline-offset-4 text-black">
              {meta.heading}
            </h1>
            <div className="text-[10pt] text-black mt-[1mm]">
              Nomor: {nomorResmi}
            </div>
          </div>

          {/* 3. Kalimat Pembuka */}
          <p className="text-[10.5pt] leading-[1.6] text-justify text-black mb-[4mm]">
            Pada hari ini, <strong>{hariTanggalStr}</strong>
            {data.waktu ? `, pukul ${data.waktu}` : ''}
            {data.tempat ? `, bertempat di ${data.tempat}` : ''}, telah dilaksanakan kegiatan{' '}
            <strong>{meta.heading.toLowerCase()}</strong> oleh Tim Bimbingan dan Konseling (BP/BK) terhadap peserta didik dengan identitas sebagai berikut:
          </p>

          {/* 4. Tabel Identitas Siswa & Metadata */}
          <table className="w-full border-collapse text-[10.5pt] leading-[1.55] text-black mb-[5mm]">
            <tbody>
              <tr>
                <td className="w-[46mm] py-[0.8mm] align-top">Nama Peserta Didik</td>
                <td className="w-[4mm] py-[0.8mm] align-top">:</td>
                <td className="py-[0.8mm] font-bold uppercase">{data.siswaNama || '-'}</td>
              </tr>
              <tr>
                <td className="py-[0.8mm] align-top">NIS / Kelas</td>
                <td className="py-[0.8mm] align-top">:</td>
                <td className="py-[0.8mm]">
                  {data.siswaNis || '-'} / {data.siswaKelas || '-'}
                </td>
              </tr>
              {data.orangTuaNama && (
                <tr>
                  <td className="py-[0.8mm] align-top">Orang Tua / Wali</td>
                  <td className="py-[0.8mm] align-top">:</td>
                  <td className="py-[0.8mm]">{data.orangTuaNama}</td>
                </tr>
              )}
              {data.judulRingkas && (
                <tr>
                  <td className="py-[0.8mm] align-top">Perihal / Judul</td>
                  <td className="py-[0.8mm] align-top">:</td>
                  <td className="py-[0.8mm] font-semibold">{data.judulRingkas}</td>
                </tr>
              )}
              {data.tipeLayanan && (
                <tr>
                  <td className="py-[0.8mm] align-top">Jenis Layanan</td>
                  <td className="py-[0.8mm] align-top">:</td>
                  <td className="py-[0.8mm]">{data.tipeLayanan}</td>
                </tr>
              )}
              {data.kategori && (
                <tr>
                  <td className="py-[0.8mm] align-top">Kategori / Prioritas</td>
                  <td className="py-[0.8mm] align-top">:</td>
                  <td className="py-[0.8mm]">{data.kategori}</td>
                </tr>
              )}
              {data.tujuanRujukan && (
                <tr>
                  <td className="py-[0.8mm] align-top">Tujuan Rujukan</td>
                  <td className="py-[0.8mm] align-top">:</td>
                  <td className="py-[0.8mm] font-semibold">{data.tujuanRujukan}</td>
                </tr>
              )}
              {data.statusLabel && (
                <tr>
                  <td className="py-[0.8mm] align-top">Status Pelaksanaan</td>
                  <td className="py-[0.8mm] align-top">:</td>
                  <td className="py-[0.8mm] font-bold">{data.statusLabel}</td>
                </tr>
              )}
            </tbody>
          </table>

          {/* 5. Uraian Permasalahan / Alasan & Hasil / Kesepakatan */}
          <div className="space-y-[4mm] text-[10.5pt] text-black mb-[6mm]">
            <div>
              <div className="font-bold mb-[1.5mm]">
                {data.type === 'RUJUKAN'
                  ? 'A. Alasan & Ringkasan Kondisi Rujukan'
                  : data.type === 'KONSELING'
                    ? 'A. Uraian Permasalahan / Topik Konseling'
                    : 'A. Latar Belakang / Alasan Pelaksanaan'}
              </div>
              <div className="border border-black p-[3mm] min-h-[22mm] leading-[1.6] text-justify whitespace-pre-line">
                {data.alasanAtauMasalah || '-'}
              </div>
            </div>

            <div>
              <div className="font-bold mb-[1.5mm]">
                {data.type === 'RUJUKAN'
                  ? 'B. Harapan Tindak Lanjut & Rekomendasi'
                  : data.type === 'KONSELING'
                    ? 'B. Hasil Konseling, Solusi & Rencana Tindak Lanjut'
                    : 'B. Catatan Berita Acara, Hasil & Kesepakatan Bersama'}
              </div>
              <div className="border border-black p-[3mm] min-h-[26mm] leading-[1.6] text-justify whitespace-pre-line">
                {data.hasilAtauSolusi || 'Belum ada catatan hasil tambahan.'}
              </div>
            </div>
          </div>

          {/* 6. Penutup */}
          <p className="text-[10.5pt] leading-[1.6] text-justify text-black mb-[6mm]">
            Demikian Berita Acara ini dibuat dengan sebenar-benarnya sebagai dokumentasi resmi layanan Bimbingan dan Konseling serta dasar tindak lanjut pembinaan peserta didik.
          </p>

          {/* 7. Tanda Tangan 2-Tier Standar (UniversalDocumentSignatures) */}
          <UniversalDocumentSignatures
            layout="triangle_2tier"
            titimangsaCity={kota}
            titimangsaDate={titimangsaDate}
            verifierLabel={meta.leftSignerPrefix}
            makerLabel="Guru Bimbingan & Konseling,"
            notesOrApprovalLabel="Mengetahui,"
            overrideSignerLeft={{
              roleTitle: meta.leftSignerRole,
              personName: leftSignerName,
              nip: '',
            }}
            overrideSignerRight={{
              roleTitle: 'Guru BK / Konselor',
              personName: guruBkNama,
              nip: guruBkNip,
            }}
            spacingHeightMm={17}
            fontFamilyClass="font-serif"
          />
        </PrintDocumentSheet>
      </div>
    </UniversalDocumentModal>
  );
});

BpbkBeritaAcaraPrintModal.displayName = 'BpbkBeritaAcaraPrintModal';
export default BpbkBeritaAcaraPrintModal;
