import React, { useRef, useState, useCallback, useEffect } from 'react';
import toast from 'react-hot-toast';
import { PenTool, CheckCircle2, Save, FileCheck2, Trash2 } from 'lucide-react';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { Button } from '@/components/ui/Button';
import { useAuthStore } from '@/store/authStore';
import { useDigitalSignaturePad } from '@/hooks/useDigitalSignaturePad';
import { useMyDigitalSignature, MY_SIGNATURE_QUERY_KEY } from '@/hooks/useMyDigitalSignature';
import { useQueryClient } from '@tanstack/react-query';

export type BpbkBeritaAcaraType =
  | 'PEMANGGILAN'
  | 'HOME_VISIT'
  | 'KONSELING'
  | 'KASUS'
  | 'RUJUKAN';

export interface BpbkBeritaAcaraData {
  type: BpbkBeritaAcaraType;
  recordId?: string;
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
  ttdPihak1?: string | null;
  ttdPetugas?: string | null;
  signedAt?: string | null;
  defaultIsPerjanjian?: boolean;
}

export interface BpbkBeritaAcaraPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: BpbkBeritaAcaraData | null;
  onSaveSignatures?: (payload: { ttd_pihak_1: string | null; ttd_petugas: string | null }) => Promise<void>;
}

const DOC_META: Record<
  BpbkBeritaAcaraType,
  {
    title: string;
    heading: string;
    agreementHeading: string;
    leftSignerRole: string;
    leftSignerPrefix: string;
    leftButtonLabel: string;
    filenamePrefix: string;
    defaultPerjanjian: boolean;
  }
> = {
  PEMANGGILAN: {
    title: 'Pratinjau Berita Acara & Perjanjian Pertemuan Orang Tua',
    heading: 'BERITA ACARA PERTEMUAN ORANG TUA / WALI SISWA',
    agreementHeading: 'BERITA ACARA & SURAT PERJANJIAN PERTEMUAN ORANG TUA / WALI',
    leftSignerRole: 'Orang Tua / Wali Siswa',
    leftSignerPrefix: 'Pihak Orang Tua / Wali,',
    leftButtonLabel: 'TTD Orang Tua / Wali',
    filenamePrefix: 'Berita_Acara_Panggilan_Ortu',
    defaultPerjanjian: true,
  },
  HOME_VISIT: {
    title: 'Pratinjau Berita Acara & Kesepakatan Home Visit',
    heading: 'BERITA ACARA KUNJUNGAN RUMAH (HOME VISIT)',
    agreementHeading: 'BERITA ACARA & KESEPAKATAN KUNJUNGAN RUMAH (HOME VISIT)',
    leftSignerRole: 'Orang Tua / Wali Siswa',
    leftSignerPrefix: 'Pihak Keluarga / Orang Tua,',
    leftButtonLabel: 'TTD Orang Tua / Wali',
    filenamePrefix: 'Berita_Acara_Home_Visit',
    defaultPerjanjian: true,
  },
  KONSELING: {
    title: 'Pratinjau Berita Acara Layanan Konseling BK',
    heading: 'BERITA ACARA PELAKSANAAN LAYANAN KONSELING',
    agreementHeading: 'BERITA ACARA & SURAT KOMITMEN LAYANAN KONSELING',
    leftSignerRole: 'Peserta Didik / Konseli',
    leftSignerPrefix: 'Konseli / Peserta Didik,',
    leftButtonLabel: 'TTD Siswa / Konseli',
    filenamePrefix: 'Berita_Acara_Konseling',
    defaultPerjanjian: false,
  },
  KASUS: {
    title: 'Pratinjau Berita Acara & Perjanjian Penanganan Kasus',
    heading: 'BERITA ACARA PENANGANAN & PEMBINAAN KASUS SISWA',
    agreementHeading: 'BERITA ACARA & SURAT PERJANJIAN PEMBINAAN KASUS SISWA',
    leftSignerRole: 'Orang Tua / Wali / Siswa',
    leftSignerPrefix: 'Yang Bersangkutan / Wali,',
    leftButtonLabel: 'TTD Siswa / Wali',
    filenamePrefix: 'Berita_Acara_Kasus_BK',
    defaultPerjanjian: true,
  },
  RUJUKAN: {
    title: 'Pratinjau Berita Acara / Surat Rujukan Kasus BK',
    heading: 'BERITA ACARA & SURAT RUJUKAN ALIH TANGAN KASUS',
    agreementHeading: 'BERITA ACARA & PERSETUJUAN RUJUKAN ALIH TANGAN KASUS',
    leftSignerRole: 'Orang Tua / Wali Siswa',
    leftSignerPrefix: 'Menyetujui Orang Tua / Wali,',
    leftButtonLabel: 'TTD Orang Tua / Wali',
    filenamePrefix: 'Berita_Acara_Rujukan_BK',
    defaultPerjanjian: true,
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
  onSaveSignatures,
}) => {
  const sheetWrapperRef = useRef<HTMLDivElement>(null);
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Digital Signature & Mode Perjanjian state
  const [ttdPihak1, setTtdPihak1] = useState<string | null>(null);
  const [ttdPetugas, setTtdPetugas] = useState<string | null>(null);
  const [hasUnsavedSig, setHasUnsavedSig] = useState(false);
  const [savingSig, setSavingSig] = useState(false);
  const [isPerjanjian, setIsPerjanjian] = useState(true);

  const { requestSignature, SignaturePadElement } = useDigitalSignaturePad();
  const { mySignature } = useMyDigitalSignature();
  const queryClient = useQueryClient();
  const headerData = usePrintHeaderData();
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (isOpen && data) {
      setTtdPihak1(data.ttdPihak1 || null);
      setTtdPetugas(data.ttdPetugas || null);
      setHasUnsavedSig(false);
      setIsPerjanjian(
        data.defaultIsPerjanjian !== undefined
          ? data.defaultIsPerjanjian
          : DOC_META[data.type].defaultPerjanjian
      );
    }
  }, [isOpen, data]);

  const handlePersistSignatures = useCallback(async () => {
    if (!onSaveSignatures || savingSig) return;
    setSavingSig(true);
    try {
      await onSaveSignatures({
        ttd_pihak_1: ttdPihak1,
        ttd_petugas: ttdPetugas,
      });
      queryClient.invalidateQueries({ queryKey: MY_SIGNATURE_QUERY_KEY });
      setHasUnsavedSig(false);
      toast.success('Tanda tangan digital berhasil disimpan permanen ke arsip BK.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan tanda tangan digital.';
      toast.error(msg);
    } finally {
      setSavingSig(false);
    }
  }, [onSaveSignatures, savingSig, ttdPihak1, ttdPetugas]);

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

  const signedTimestampStr = data.signedAt
    ? new Date(data.signedAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ttdPihak1 || ttdPetugas
      ? new Date().toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  const signatureToolbar = (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-200/70 dark:border-indigo-800/50 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-extrabold text-indigo-800 dark:text-indigo-200 uppercase tracking-wider mr-1 flex items-center gap-1">
          <PenTool size={13} /> TTD Digital Langsung:
        </span>

        {/* TTD Pihak 1 (Orang Tua / Wali / Siswa) */}
        <div className="inline-flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              requestSignature(
                (sig) => {
                  setTtdPihak1(sig);
                  setHasUnsavedSig(true);
                },
                {
                  title: meta.leftButtonLabel,
                  subtitle: `Silakan goreskan tanda tangan digital ${meta.leftSignerRole} langsung di layar`,
                  penName: data.type === 'KONSELING' ? data.siswaNama : data.orangTuaNama || meta.leftSignerRole,
                  initialSignature: ttdPihak1,
                }
              )
            }
            className={
              ttdPihak1
                ? 'h-7 px-2.5 text-[11px] font-bold bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                : 'h-7 px-2.5 text-[11px] font-bold bg-white border-indigo-300 text-indigo-700 hover:bg-indigo-50'
            }
          >
            {ttdPihak1 ? <CheckCircle2 size={12} className="mr-1" /> : <PenTool size={12} className="mr-1" />}
            {meta.leftButtonLabel}
          </Button>
          {ttdPihak1 && (
            <button
              type="button"
              onClick={() => {
                setTtdPihak1(null);
                setHasUnsavedSig(true);
              }}
              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
              title="Hapus TTD Pihak 1"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>

        {/* TTD Guru BK */}
        <div className="inline-flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              requestSignature(
                (sig) => {
                  setTtdPetugas(sig);
                  setHasUnsavedSig(true);
                },
                {
                  title: 'TTD Digital Guru BK / Konselor',
                  subtitle: 'Goreskan tanda tangan digital Guru BK untuk pengesahan dokumen',
                  penName: guruBkNama,
                  initialSignature: ttdPetugas,
                }
              )
            }
            className={
              ttdPetugas
                ? 'h-7 px-2.5 text-[11px] font-bold bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                : 'h-7 px-2.5 text-[11px] font-bold bg-white border-indigo-300 text-indigo-700 hover:bg-indigo-50'
            }
          >
            {ttdPetugas ? <CheckCircle2 size={12} className="mr-1" /> : <PenTool size={12} className="mr-1" />}
            TTD Guru BK
          </Button>
          {ttdPetugas ? (
            <button
              type="button"
              onClick={() => {
                setTtdPetugas(null);
                setHasUnsavedSig(true);
              }}
              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
              title="Hapus TTD Guru BK"
            >
              <Trash2 size={12} />
            </button>
          ) : mySignature ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setTtdPetugas(mySignature);
                setHasUnsavedSig(true);
              }}
              className="h-7 px-2 text-[10px] font-bold bg-emerald-50/70 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
              title="Tempel TTD Digital Default milik Anda yang tersimpan di profil"
            >
              Pakai TTD Default
            </Button>
          ) : null}
        </div>

        {onSaveSignatures && hasUnsavedSig && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={savingSig}
            onClick={handlePersistSignatures}
            className="h-7 px-3 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Save size={12} className="mr-1" />
            {savingSig ? 'Menyimpan...' : 'Simpan TTD ke Arsip'}
          </Button>
        )}
      </div>

      {/* Mode Perjanjian / Komitmen Toggle */}
      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={isPerjanjian}
          onChange={(e) => setIsPerjanjian(e.target.checked)}
          className="w-3.5 h-3.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
        />
        <FileCheck2 size={13} className="text-indigo-600" />
        <span>Mode Surat Perjanjian / Komitmen</span>
      </label>
    </div>
  );

  return (
    <>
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
        subHeader={signatureToolbar}
      >
        <div ref={sheetWrapperRef}>
          <PrintDocumentSheet
            orientation="portrait"
            pageNumber={1}
            totalPages={1}
            footerText={`Dokumen Resmi Layanan BP/BK • ${nomorResmi}${signedTimestampStr ? ` • Ditandatangani Digital (${signedTimestampStr})` : ''}`}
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
            <div className="text-center mt-[4mm] mb-[4.5mm]">
              <h1 className="text-[12pt] font-bold uppercase tracking-wide underline underline-offset-4 text-black">
                {isPerjanjian ? meta.agreementHeading : meta.heading}
              </h1>
              <div className="text-[10pt] text-black mt-[1mm]">
                Nomor: {nomorResmi}
              </div>
            </div>

            {/* 3. Kalimat Pembuka */}
            <p className="text-[10.5pt] leading-[1.55] text-justify text-black mb-[3.5mm]">
              Pada hari ini, <strong>{hariTanggalStr}</strong>
              {data.waktu ? `, pukul ${data.waktu}` : ''}
              {data.tempat ? `, bertempat di ${data.tempat}` : ''}, telah dilaksanakan kegiatan{' '}
              <strong>{(isPerjanjian ? meta.agreementHeading : meta.heading).toLowerCase()}</strong> oleh Tim Bimbingan dan Konseling (BP/BK) terhadap peserta didik dengan identitas sebagai berikut:
            </p>

            {/* 4. Tabel Identitas Siswa & Metadata */}
            <table className="w-full border-collapse text-[10.5pt] leading-[1.5] text-black mb-[4mm]">
              <tbody>
                <tr>
                  <td className="w-[46mm] py-[0.7mm] align-top">Nama Peserta Didik</td>
                  <td className="w-[4mm] py-[0.7mm] align-top">:</td>
                  <td className="py-[0.7mm] font-bold uppercase">{data.siswaNama || '-'}</td>
                </tr>
                <tr>
                  <td className="py-[0.7mm] align-top">NIS / Kelas</td>
                  <td className="py-[0.7mm] align-top">:</td>
                  <td className="py-[0.7mm]">
                    {data.siswaNis || '-'} / {data.siswaKelas || '-'}
                  </td>
                </tr>
                {data.orangTuaNama && (
                  <tr>
                    <td className="py-[0.7mm] align-top">Orang Tua / Wali</td>
                    <td className="py-[0.7mm] align-top">:</td>
                    <td className="py-[0.7mm]">{data.orangTuaNama}</td>
                  </tr>
                )}
                {data.judulRingkas && (
                  <tr>
                    <td className="py-[0.7mm] align-top">Perihal / Judul</td>
                    <td className="py-[0.7mm] align-top">:</td>
                    <td className="py-[0.7mm] font-semibold">{data.judulRingkas}</td>
                  </tr>
                )}
                {data.tipeLayanan && (
                  <tr>
                    <td className="py-[0.7mm] align-top">Jenis Layanan</td>
                    <td className="py-[0.7mm] align-top">:</td>
                    <td className="py-[0.7mm]">{data.tipeLayanan}</td>
                  </tr>
                )}
                {data.kategori && (
                  <tr>
                    <td className="py-[0.7mm] align-top">Kategori / Prioritas</td>
                    <td className="py-[0.7mm] align-top">:</td>
                    <td className="py-[0.7mm]">{data.kategori}</td>
                  </tr>
                )}
                {data.tujuanRujukan && (
                  <tr>
                    <td className="py-[0.7mm] align-top">Tujuan Rujukan</td>
                    <td className="py-[0.7mm] align-top">:</td>
                    <td className="py-[0.7mm] font-semibold">{data.tujuanRujukan}</td>
                  </tr>
                )}
                {data.statusLabel && (
                  <tr>
                    <td className="py-[0.7mm] align-top">Status Pelaksanaan</td>
                    <td className="py-[0.7mm] align-top">:</td>
                    <td className="py-[0.7mm] font-bold">{data.statusLabel}</td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* 5. Uraian Permasalahan / Alasan & Hasil / Kesepakatan */}
            <div className="space-y-[3.5mm] text-[10.5pt] text-black mb-[4.5mm]">
              <div>
                <div className="font-bold mb-[1mm]">
                  {data.type === 'RUJUKAN'
                    ? 'A. Alasan & Ringkasan Kondisi Rujukan'
                    : data.type === 'KONSELING'
                      ? 'A. Uraian Permasalahan / Topik Konseling'
                      : 'A. Latar Belakang / Alasan Pelaksanaan'}
                </div>
                <div className="border border-black p-[2.8mm] min-h-[18mm] leading-[1.55] text-justify whitespace-pre-line">
                  {data.alasanAtauMasalah || '-'}
                </div>
              </div>

              <div>
                <div className="font-bold mb-[1mm]">
                  {data.type === 'RUJUKAN'
                    ? 'B. Harapan Tindak Lanjut & Rekomendasi'
                    : data.type === 'KONSELING'
                      ? 'B. Hasil Konseling, Solusi & Rencana Tindak Lanjut'
                      : 'B. Catatan Berita Acara, Hasil & Kesepakatan Bersama'}
                </div>
                <div className="border border-black p-[2.8mm] min-h-[22mm] leading-[1.55] text-justify whitespace-pre-line">
                  {data.hasilAtauSolusi || 'Belum ada catatan hasil tambahan.'}
                </div>
              </div>
            </div>

            {/* 5b. Klausul Perjanjian & Komitmen Bersama (jika Mode Perjanjian aktif) */}
            {isPerjanjian && (
              <div className="border border-black bg-slate-50/40 p-[2.8mm] mb-[4mm] text-[10pt] leading-[1.5] text-justify text-black">
                <div className="font-bold uppercase text-[9.5pt] mb-[1mm]">
                  Pernyataan &amp; Kesepakatan Bersama:
                </div>
                <p>
                  Dengan membubuhkan tanda tangan (fisik maupun tanda tangan elektronik) di bawah ini, kedua belah pihak menyatakan telah membaca, memahami, dan menyepakati seluruh catatan hasil, komitmen pembinaan, serta rencana tindak lanjut sebagaimana tercantum di atas dengan penuh tanggung jawab dan tanpa paksaan dari pihak mana pun.
                </p>
              </div>
            )}

            {/* 6. Penutup */}
            <p className="text-[10pt] leading-[1.55] text-justify text-black mb-[4.5mm]">
              Demikian {isPerjanjian ? 'Berita Acara & Kesepakatan' : 'Berita Acara'} ini dibuat dengan sebenar-benarnya sebagai dokumentasi resmi layanan Bimbingan dan Konseling serta dasar tindak lanjut pembinaan peserta didik.
            </p>

            {/* 7. Tanda Tangan 2-Tier Standar (UniversalDocumentSignatures + Digital Signature Images) */}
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
                signatureImage: ttdPihak1 || undefined,
              }}
              overrideSignerRight={{
                roleTitle: 'Guru BK / Konselor',
                personName: guruBkNama,
                nip: guruBkNip,
                signatureImage: ttdPetugas || undefined,
              }}
              spacingHeightMm={17}
              fontFamilyClass="font-serif"
            />
          </PrintDocumentSheet>
        </div>
      </UniversalDocumentModal>

      {/* Universal Digital Signature Pad Modal */}
      {SignaturePadElement}
    </>
  );
});

BpbkBeritaAcaraPrintModal.displayName = 'BpbkBeritaAcaraPrintModal';
export default BpbkBeritaAcaraPrintModal;
