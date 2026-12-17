import React, { useEffect, useMemo, useState } from 'react';
import {
  UniversalDocumentModal,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { SlidersHorizontal, UserCheck, RotateCcw, X, Loader2 } from 'lucide-react';
import {
  getRekapBulananSiswa,
  getRekapSemesterSiswa,
  type RekapSemesterSiswaData,
} from '@/api/attendanceGerbang.api';
import { siswaApi } from '@/api/academic.api';
import { raporApi } from '@/api/rapor.api';
import { downloadPrintSheetsAsPdf } from '@/utils/print/capturePrintSheetsToPdf';
import type { MapelMatrixData } from './MapelMultiChannelMatrixTable';
import { TrackingSiswaDocumentSheet } from './TrackingSiswaDocumentSheet';

export interface BatchTrackingStudentItem {
  siswa_id: string;
  nama_siswa: string;
  nis?: string | null;
}

export interface TrackingSiswaBatchPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  kelasId?: string;
  kelasNama?: string;
  tahunPelajaran?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  viewMode?: 'MATRIX' | 'SEMESTER';
  bulan: string;
  waliKelasNama?: string;
  waliKelasNip?: string;
  students: BatchTrackingStudentItem[];
}

interface LoadedStudentSheetData {
  siswa_id: string;
  nama_siswa: string;
  nis: string;
  foto?: string | null;
  matrixData?: MapelMatrixData;
  semesterData?: RekapSemesterSiswaData;
  channelSummary?: {
    gerbang?: {
      total_hadir: number;
      total_terlambat: number;
      total_tap_gantung: number;
    };
    pembiasaan?: {
      total_hadir: number;
      total_alpa: number;
    };
    kbm?: {
      persentase: number;
      total_sesi: number;
      hadir_sesi: number;
      alpa_sesi: number;
    };
    pkl?: {
      is_active: boolean;
      total_hadir: number;
      mitra_nama?: string | null;
    };
    anomali_count?: number;
  };
}

export const TrackingSiswaBatchPrintModal: React.FC<TrackingSiswaBatchPrintModalProps> = ({
  isOpen,
  onClose,
  kelasId,
  kelasNama = 'Kelas',
  tahunPelajaran = '2026/2027',
  tahunPelajaranId,
  semesterId,
  viewMode = 'MATRIX',
  bulan,
  waliKelasNama = '',
  waliKelasNip = '',
  students = [],
}) => {
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [showLogoSekolah, setShowLogoSekolah] = useState<boolean>(true);
  const [showLogoDaerah, setShowLogoDaerah] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [showTtdConfig, setShowTtdConfig] = useState<boolean>(false);
  const [includeOrtuTtd, setIncludeOrtuTtd] = useState<boolean>(false);

  const [loadedSheets, setLoadedSheets] = useState<LoadedStudentSheetData[]>([]);
  const [isLoadingBatch, setIsLoadingBatch] = useState<boolean>(false);
  const [loadedCount, setLoadedCount] = useState<number>(0);

  const { tenantInfo, rawSekolah } = usePrintHeaderData();
  const sekolahMeta = rawSekolah as unknown as {
    kepala_sekolah?: string;
    nama_kepala_sekolah?: string;
    nip_kepala?: string;
    nip_kepala_sekolah?: string;
    kota?: string;
    kabupaten?: string;
  } | null;
  const tenantMeta = tenantInfo as unknown as { nama_kepsek?: string } | null;
  const rawKepsekNama =
    sekolahMeta?.kepala_sekolah ||
    sekolahMeta?.nama_kepala_sekolah ||
    tenantMeta?.nama_kepsek ||
    'Kepala Sekolah';
  const rawNipKepsek =
    sekolahMeta?.nip_kepala || sekolahMeta?.nip_kepala_sekolah || '';
  const rawKotaSekolah =
    sekolahMeta?.kota || sekolahMeta?.kabupaten || 'Purwakarta';
  const rawTanggal = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const [customWalasNama, setCustomWalasNama] = useState<string>(waliKelasNama);
  const [customWalasNip, setCustomWalasNip] = useState<string>(waliKelasNip);
  const [customKepsekNama, setCustomKepsekNama] = useState<string>(rawKepsekNama);
  const [customKepsekNip, setCustomKepsekNip] = useState<string>(rawNipKepsek);
  const [customTitimangsa, setCustomTitimangsa] = useState<string>(
    `${rawKotaSekolah}, ${rawTanggal}`
  );

  useEffect(() => {
    if (waliKelasNama && waliKelasNama !== 'Wali Kelas') setCustomWalasNama(waliKelasNama);
    if (waliKelasNip) setCustomWalasNip(waliKelasNip);
  }, [waliKelasNama, waliKelasNip]);

  useEffect(() => {
    if (rawKepsekNama && rawKepsekNama !== 'Kepala Sekolah') setCustomKepsekNama(rawKepsekNama);
    if (rawNipKepsek) setCustomKepsekNip(rawNipKepsek);
  }, [rawKepsekNama, rawNipKepsek]);

  const raporSettingsQuery = useQuery({
    queryKey: ['rapor-settings-tracking-batch-print', tahunPelajaranId || 'ACTIVE', semesterId || 'ACTIVE'],
    queryFn: () =>
      raporApi.getRaporSettings({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
      }),
    enabled: isOpen && viewMode === 'SEMESTER',
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (viewMode !== 'SEMESTER') return;
    const settings = raporSettingsQuery.data;
    if (!settings) return;
    const city = settings.tempat_terbit || rawKotaSekolah;
    const activeSemName = loadedSheets[0]?.semesterData?.semester_nama || '';
    const isGenap = /genap|2/i.test(activeSemName);
    const rawDate = isGenap
      ? settings.tanggal_rapor_genap || settings.tanggal_rapor
      : settings.tanggal_rapor_ganjil || settings.tanggal_rapor;
    if (rawDate) {
      const parsed = new Date(rawDate);
      const formattedDate = !Number.isNaN(parsed.getTime())
        ? parsed.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
        : rawDate;
      setCustomTitimangsa(`${city}, ${formattedDate}`);
    } else if (settings.tempat_terbit) {
      setCustomTitimangsa(`${city}, ${rawTanggal}`);
    }
  }, [viewMode, raporSettingsQuery.data, loadedSheets, rawKotaSekolah, rawTanggal]);

  const bulanFormatted = useMemo(() => {
    if (!bulan) return 'Bulan Berjalan';
    if (/^\d{4}-\d{2}/.test(bulan)) {
      const [y, m] = bulan.split('-');
      const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }
    return bulan;
  }, [bulan]);

  useEffect(() => {
    if (!isOpen || students.length === 0) return;
    let cancelled = false;

    const fetchAll = async () => {
      setIsLoadingBatch(true);
      setLoadedCount(0);
      setLoadedSheets([]);

      const fotoMap = new Map<string, string | null>();
      if (kelasId) {
        try {
          const siswaRes = await siswaApi.getAll({ kelas_id: kelasId, limit: 1000 });
          const list = Array.isArray(siswaRes?.data)
            ? (siswaRes.data as Array<{ id?: string; foto?: string | null }>)
            : [];
          for (const item of list) {
            if (item?.id) fotoMap.set(item.id, item.foto || null);
          }
        } catch {
          // ignore photo preload error
        }
      }

      const results: LoadedStudentSheetData[] = [];
      const chunkSize = 6;

      for (let i = 0; i < students.length; i += chunkSize) {
        if (cancelled) return;
        const chunk = students.slice(i, i + chunkSize);
        const chunkRes = await Promise.all(
          chunk?.map(async (st) => {
            try {
              if (viewMode === 'SEMESTER') {
                const semRes = await getRekapSemesterSiswa(st.siswa_id, {
                  tahun_pelajaran_id: tahunPelajaranId,
                  semester_id: semesterId,
                });
                return {
                  siswa_id: st.siswa_id,
                  nama_siswa: st.nama_siswa,
                  nis: st.nis || '-',
                  foto: fotoMap.get(st.siswa_id) || null,
                  semesterData: (semRes?.data || undefined) as RekapSemesterSiswaData | undefined,
                } satisfies LoadedStudentSheetData;
              }
              const res = await getRekapBulananSiswa(st.siswa_id, { bulan });
              const payload = (res?.data || res || null) as unknown as {
                mapel_matrix?: MapelMatrixData;
                statistik?: {
                  channel_summary?: LoadedStudentSheetData['channelSummary'];
                };
              } | null;

              return {
                siswa_id: st.siswa_id,
                nama_siswa: st.nama_siswa,
                nis: st.nis || '-',
                foto: fotoMap.get(st.siswa_id) || null,
                matrixData: payload?.mapel_matrix,
                channelSummary: payload?.statistik?.channel_summary,
              } satisfies LoadedStudentSheetData;
            } catch {
              return {
                siswa_id: st.siswa_id,
                nama_siswa: st.nama_siswa,
                nis: st.nis || '-',
                foto: fotoMap.get(st.siswa_id) || null,
              } satisfies LoadedStudentSheetData;
            }
          })
        );

        results.push(...chunkRes);
        if (!cancelled) {
          setLoadedCount(results.length);
          setLoadedSheets([...results]);
        }
      }

      if (!cancelled) {
        setIsLoadingBatch(false);
      }
    };

    fetchAll();
    return () => {
      cancelled = true;
    };
  }, [isOpen, students, kelasId, bulan, viewMode, tahunPelajaranId, semesterId]);

  const handleResetTtd = () => {
    setCustomWalasNama(waliKelasNama);
    setCustomWalasNip(waliKelasNip);
    setCustomKepsekNama(rawKepsekNama);
    setCustomKepsekNip(rawNipKepsek);
    setCustomTitimangsa(`${rawKotaSekolah}, ${rawTanggal}`);
    setIncludeOrtuTtd(false);
    toast.success('Pengaturan penandatangan dikembalikan ke profil resmi.');
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    const toastId = toast.loading(
      `Sedang merender PDF Tracking Sekaligus (${loadedSheets.length} siswa)...`
    );

    try {
      const safeKelas = kelasNama.replace(/[^a-zA-Z0-9]/g, '_');
      const fileName =
        viewMode === 'SEMESTER'
          ? `Tracking_Semester_Sekaligus_${safeKelas}.pdf`
          : `Tracking_Presensi_Sekaligus_${safeKelas}_${bulan || 'Bulan'}.pdf`;

      const { pageCount } = await downloadPrintSheetsAsPdf({
        fileName,
        orientation,
        scale: 1.8,
        quality: 0.86,
        onProgress: (cur, tot) => {
          toast.loading(`Merender lembar ${cur} dari ${tot} siswa...`, { id: toastId });
        },
      });
      toast.success(`PDF Tracking Sekaligus (${pageCount} lembar) berhasil diunduh!`, {
        id: toastId,
      });
    } catch (err) {
      console.error('[Batch Tracking PDF Error]', err);
      toast.error('Gagal merender PDF massal, membuka dialog cetak browser...', { id: toastId });
      window.print();
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Cetak Tracking Sekaligus — ${kelasNama}`}
      subtitle={
        viewMode === 'SEMESTER'
          ? `Lembar akumulasi 1 semester ${students.length} siswa (TP. ${tahunPelajaran})`
          : `Lembar pelacakan multi-channel ${students.length} siswa · Bulan ${bulanFormatted} (TP. ${tahunPelajaran})`
      }
      orientation={orientation}
      allowOrientationToggle={true}
      onOrientationChange={setOrientation}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      allowLogoToggles={true}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExporting ? 'Memproses...' : `Unduh PDF (${loadedSheets.length})`}
      printButtonText={`Cetak Semua (${loadedSheets.length})`}
      extraActions={
        <button
          type="button"
          onClick={() => setShowTtdConfig(!showTtdConfig)}
          className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer"
          title="Atur Nama & NIP Penandatangan"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
          <span className="hidden sm:inline">Penandatangan</span>
        </button>
      }
    >
      {showTtdConfig && (
        <div className="mb-4 p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 space-y-3 print:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <span>Konfigurasi Penandatangan Dokumen</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetTtd}
                className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset Default
              </button>
              <button
                type="button"
                onClick={() => setShowTtdConfig(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Titimangsa Dokumen
              </label>
              <input
                type="text"
                value={customTitimangsa}
                onChange={(e) => setCustomTitimangsa(e.target.value)}
                className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Wali Kelas
              </label>
              <input
                type="text"
                value={customWalasNama}
                onChange={(e) => setCustomWalasNama(e.target.value)}
                placeholder="Nama Wali Kelas"
                className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-1"
              />
              <input
                type="text"
                value={customWalasNip}
                onChange={(e) => setCustomWalasNip(e.target.value)}
                placeholder="NIP Wali Kelas"
                className="w-full text-[11px] font-mono px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Kepala Sekolah
              </label>
              <input
                type="text"
                value={customKepsekNama}
                onChange={(e) => setCustomKepsekNama(e.target.value)}
                placeholder="Nama Kepala Sekolah"
                className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-1"
              />
              <input
                type="text"
                value={customKepsekNip}
                onChange={(e) => setCustomKepsekNip(e.target.value)}
                placeholder="NIP Kepala Sekolah"
                className="w-full text-[11px] font-mono px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeOrtuTtd}
              onChange={(e) => setIncludeOrtuTtd(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Sertakan TTD Orang Tua / Wali Siswa (mode laporan ke orang tua; default hanya Kepala Sekolah &amp; Wali Kelas)</span>
          </label>
        </div>
      )}

      {isLoadingBatch && (
        <div className="mb-4 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between text-xs text-indigo-800 dark:text-indigo-200 print:hidden">
          <div className="flex items-center gap-2 font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Menyiapkan lembar pelacakan presensi siswa...</span>
          </div>
          <span className="font-black">
            {loadedCount} / {students.length} Siswa
          </span>
        </div>
      )}

      <div className="space-y-6 print:space-y-0">
        {loadedSheets?.map((item) => (
          <TrackingSiswaDocumentSheet
            key={item.siswa_id}
            siswaNama={item.nama_siswa}
            siswaNis={item.nis}
            siswaFoto={item.foto}
            includeOrtuTtd={includeOrtuTtd}
            kelasId={kelasId}
            kelasNama={kelasNama}
            tahunPelajaran={tahunPelajaran}
            tahunPelajaranId={tahunPelajaranId}
            semesterId={semesterId}
            bulan={bulan}
            viewMode={viewMode}
            semesterData={item.semesterData}
            matrixData={item.matrixData}
            channelSummary={item.channelSummary}
            orientation={orientation}
            showLogoDaerah={showLogoDaerah}
            showLogoSekolah={showLogoSekolah}
            customWalasNama={customWalasNama}
            customWalasNip={customWalasNip}
            customKepsekNama={customKepsekNama}
            customKepsekNip={customKepsekNip}
            customTitimangsa={customTitimangsa}
            waliKelasNama={waliKelasNama}
            waliKelasNip={waliKelasNip}
          />
        ))}
      </div>
    </UniversalDocumentModal>
  );
};

export default TrackingSiswaBatchPrintModal;
