import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
} from '@/components/ui/PrintHeader';
import { UniversalDocumentSignatures } from '@/components/ui/UniversalDocumentSignatures';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import { capturePrintSheetsToPdfBlob, sanitizePdfFileName } from '@/utils/print/capturePrintSheetsToPdf';
import { exportPlenoBap, type PlenoBapExportData } from '@/api/academic/pleno.api';

export interface PlenoBapPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string | null;
}

export const PlenoBapPrintModal: React.FC<PlenoBapPrintModalProps> = ({
  isOpen,
  onClose,
  sessionId,
}) => {
  const sheetContainerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [bapData, setBapData] = useState<PlenoBapExportData | null>(null);
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);

  useEffect(() => {
    if (!isOpen || !sessionId) return;
    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        const res = await exportPlenoBap(sessionId);
        if (!cancelled && res?.data) {
          setBapData(res.data);
        }
      } catch (err: any) {
        if (!cancelled) {
          toast.error(err?.message || 'Gagal memuat data Berita Acara Pleno');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, sessionId]);

  const session = bapData?.session;
  const attendances = bapData?.attendances || [];
  const rombels = bapData?.rombels || [];
  const minutes = bapData?.minutes || [];

  const signers = useDocumentSigners({
    tahunPelajaranId: session?.tahun_pelajaran_id,
    semesterId: session?.semester_id,
    skipFetch: !isOpen || !session,
  });

  const formattedDate = useMemo(() => {
    if (!session?.date) return '-';
    try {
      const d = new Date(session.date);
      if (isNaN(d.getTime())) return session.date;
      return d.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return session.date;
    }
  }, [session?.date]);

  const totals = useMemo(() => {
    return rombels.reduce(
      (acc, r) => {
        const siswa = Number(r.total_students || 0);
        const green = Number(r.green_count || 0);
        const yellow = Number(r.yellow_count || 0);
        const red = Number(r.red_count || 0);
        const mutasi = Number(r.mutasi_count || 0);
        acc.siswa += siswa;
        acc.green += green;
        acc.yellow += yellow;
        acc.red += red;
        acc.mutasi += mutasi;
        return acc;
      },
      { siswa: 0, green: 0, yellow: 0, red: 0, mutasi: 0 }
    );
  }, [rombels]);

  const presentCount = useMemo(
    () => attendances.filter((a) => a.is_present).length,
    [attendances]
  );

  const pdfFilename = useMemo(() => {
    const label = session?.nomor_bap || session?.title || 'BAP_SIDANG_PLENO';
    return sanitizePdfFileName(`BAP_${label}`);
  }, [session?.nomor_bap, session?.title]);

  const handleDownloadPdf = async () => {
    if (!sheetContainerRef.current || isExportingPdf) return;
    try {
      setIsExportingPdf(true);
      toast.loading('Menyiapkan berkas PDF BAP Resmi...', { id: 'pleno-bap-pdf' });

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

      toast.success('Berkas PDF BAP berhasil diunduh', { id: 'pleno-bap-pdf' });
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengunduh PDF. Silakan gunakan tombol Cetak.', {
        id: 'pleno-bap-pdf',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (!isOpen) return null;

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Berita Acara Sidang Pleno (BAP)"
      subtitle={
        session
          ? `${session.nomor_bap ? `No. ${session.nomor_bap} • ` : ''}${session.title}`
          : 'Memuat dokumen resmi...'
      }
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
      {loading || !session ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-600">
          <RefreshCw className="w-8 h-8 animate-spin text-indigo-600" />
          <p className="text-xs font-medium">Menyusun Berita Acara Sidang Pleno...</p>
        </div>
      ) : (
        <div ref={sheetContainerRef}>
          <PrintDocumentSheet
            orientation="portrait"
            pageNumber={1}
            totalPages={1}
            footerText={`Berita Acara Sidang Pleno • ${session.nomor_bap || session.title}`}
          >
            <PrintHeader
              showLogoDaerah={showLogoDaerah}
              showLogoSekolah={showLogoSekolah}
            />

            {/* Judul Dokumen */}
            <div className="text-center my-3 pb-2 border-b-2 border-slate-900">
              <h2 className="text-sm font-bold tracking-tight text-slate-900 uppercase">
                BERITA ACARA SIDANG PLENO KENAIKAN KELAS &amp; KELULUSAN
              </h2>
              <p className="text-xs font-semibold text-slate-800 uppercase mt-0.5">
                {session.title}
              </p>
              <p className="text-[11px] font-mono text-slate-700 mt-0.5">
                Nomor: {session.nomor_bap || 'DRAFT (BELUM DIFINALISASI)'}
              </p>
              <p className="text-[10.5px] text-slate-600 mt-0.5">
                Tahun Pelajaran {session.TahunPelajaran?.tahun || '-'} • Semester{' '}
                {(session.Semester as any)?.nama_semester || session.Semester?.semester || '-'}
              </p>
            </div>

            {/* Narasi Pembuka Berita Acara */}
            <div className="text-[11px] text-slate-900 text-justify leading-relaxed mb-3">
              Pada hari ini, <span className="font-semibold">{formattedDate}</span>, mulai pukul{' '}
              <span className="font-semibold">{session.start_time} WIB</span> bertempat di{' '}
              <span className="font-semibold">{session.location}</span>, telah dilaksanakan{' '}
              <span className="font-semibold">Sidang Pleno Dewan Guru</span> dengan kehadiran{' '}
              <span className="font-semibold">
                {presentCount} dari {attendances.length || session.total_eligible_voters} peserta
              </span>{' '}
              (target kuorum {session.quorum_target} orang — status:{' '}
              <span className="font-semibold uppercase">
                {session.is_quorum_reached ? 'Kuorum Tercapai' : 'Belum Kuorum'}
              </span>
              ) dengan ringkasan keputusan per rombongan belajar sebagai berikut:
            </div>

            {/* Tabel Rekap Keputusan Per Rombel */}
            <div className="mb-3">
              <h3 className="text-[11px] font-bold uppercase text-slate-900 mb-1.5">
                I. Rekapitulasi Putusan Evaluasi Per Rombongan Belajar
              </h3>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold">
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-8">No</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Rombel</th>
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-14">Tingkat</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Wali Kelas</th>
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-12">Siswa</th>
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-12">Naik</th>
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-14">Bersyarat</th>
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-12">Tinggal</th>
                    <th className="border border-slate-400 px-1.5 py-1 text-center w-14">Mutasi</th>
                  </tr>
                </thead>
                <tbody>
                  {rombels.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="border border-slate-400 px-2 py-3 text-center text-slate-500">
                        Belum ada data rombongan belajar tercatat.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {rombels.map((r, idx) => (
                        <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : ''}>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center">{idx + 1}</td>
                          <td className="border border-slate-400 px-2 py-0.5 font-semibold text-slate-900">
                            {r.Kelas?.nama_kelas || '-'}
                          </td>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center">
                            {r.Kelas?.tingkat ?? '-'}
                          </td>
                          <td className="border border-slate-400 px-2 py-0.5 text-slate-800">
                            {r.wali_kelas?.nama_lengkap || '-'}
                          </td>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center font-medium">
                            {r.total_students}
                          </td>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center font-semibold">
                            {r.green_count}
                          </td>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center font-semibold">
                            {r.yellow_count}
                          </td>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center font-semibold">
                            {r.red_count}
                          </td>
                          <td className="border border-slate-400 px-1.5 py-0.5 text-center">
                            {r.mutasi_count || 0}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 font-bold text-slate-900">
                        <td colSpan={4} className="border border-slate-400 px-2 py-1 text-right uppercase">
                          Total Keseluruhan ({rombels.length} Rombel)
                        </td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">{totals.siswa}</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">{totals.green}</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">{totals.yellow}</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">{totals.red}</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">{totals.mutasi}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>

            {/* Risalah & Catatan Penutup */}
            <div className="mb-4 space-y-2 text-[10.5px]">
              <h3 className="text-[11px] font-bold uppercase text-slate-900">
                II. Risalah Pokok &amp; Catatan Penutup Sidang
              </h3>
              {minutes.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1 text-slate-800">
                  {minutes.slice(0, 6).map((m) => (
                    <li key={m.id}>
                      <span className="font-semibold">{m.topic}</span>
                      {m.speaker_name ? ` (${m.speaker_name})` : ''}: {m.content}
                      {m.action_item ? ` — Tindak lanjut: ${m.action_item}` : ''}
                    </li>
                  ))}
                  {minutes.length > 6 && (
                    <li className="italic text-slate-600">
                      ...dan {minutes.length - 6} catatan risalah tambahan terdokumentasi di sistem.
                    </li>
                  )}
                </ul>
              ) : (
                <p className="text-slate-600 italic">Tidak ada catatan risalah khusus.</p>
              )}

              {session.closing_notes && (
                <div className="p-2 border border-slate-300 bg-slate-50 rounded text-[10.5px] text-slate-800">
                  <span className="font-semibold">Catatan Penutup Pimpinan Sidang: </span>
                  {session.closing_notes}
                </div>
              )}
            </div>

            {/* Blok Tanda Tangan Resmi */}
            <div className="mt-4 pt-2 break-inside-avoid">
              <UniversalDocumentSignatures
                layout="dual_custom"
                tahunPelajaranId={session.tahun_pelajaran_id}
                semesterId={session.semester_id}
                showTitimangsa={true}
                spacingHeightMm={18}
                signerLeft={signers.wakaKurikulum}
                overrideSignerLeft={{
                  headerPrefix: 'Disiapkan / Diverifikasi oleh,',
                  roleTitle: signers.wakaKurikulum.roleTitle || 'Wakasek Bidang Kurikulum',
                }}
                signerRight={signers.kepsek}
                overrideSignerRight={{
                  headerPrefix: 'Mengetahui / Mengesahkan,',
                  roleTitle: signers.kepsek.roleTitle || 'Kepala Sekolah',
                }}
              />
            </div>
          </PrintDocumentSheet>
        </div>
      )}
    </UniversalDocumentModal>
  );
};

export default PlenoBapPrintModal;
