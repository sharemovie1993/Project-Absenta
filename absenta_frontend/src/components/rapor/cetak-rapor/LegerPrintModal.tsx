import React, { useRef, useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import { raporApi } from '@/api/rapor.api';
import { getShortSubjectName } from '@/utils/mapelAbbreviator';
import { capturePrintSheetsToPdfBlob, sanitizePdfFileName } from '@/utils/print/capturePrintSheetsToPdf';
import { generateLegerPdf } from '@/utils/print/rapor/renderLeger';
import { printPdfBlobUrl, downloadPdfBlobUrl } from '@/utils/print/printPdfBlob';
import { formatIndoDate } from '@/utils/print/rapor/raporShared';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { SlidersHorizontal, RotateCcw, X, Layers, FileText, Loader2, CalendarRange } from 'lucide-react';
import type { LegerPeriodOption } from '@/types/cetakRapor.types';

export interface LegerPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  kelasId: string;
  kelasNama?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  tahunPelajaranNama?: string;
  semesterNama?: string;
  waliKelasNama?: string;
  waliKelasNip?: string;
  initialLegerData?: any;
  periodOptions?: LegerPeriodOption[];
  initialTarget?: LegerPeriodOption | null;
}

const MAPEL_PALETTE: Array<{ bg: string; tint: string }> = [
  { bg: '#f59e0b', tint: '#fffbeb' }, // PABP
  { bg: '#15803d', tint: '#f0fdf4' }, // Pancasila / PPKn
  { bg: '#2563eb', tint: '#eff6ff' }, // B. Indo
  { bg: '#9333ea', tint: '#faf5ff' }, // PJOK
  { bg: '#1e3a8a', tint: '#eef2ff' }, // Sejarah
  { bg: '#d97706', tint: '#fffbeb' }, // Seni Budaya
  { bg: '#65a30d', tint: '#f7fee7' }, // MTK
  { bg: '#ea580c', tint: '#fff7ed' }, // B. Inggris
  { bg: '#f97316', tint: '#fff7ed' }, // Informatika
  { bg: '#0284c7', tint: '#f0f9ff' }, // IPAS
  { bg: '#0d9488', tint: '#f0fdfa' }, // DDPK
  { bg: '#3b82f6', tint: '#eff6ff' }, // Koding
  { bg: '#334155', tint: '#f8fafc' }, // B. Sunda
  { bg: '#7c3aed', tint: '#f5f3ff' },
  { bg: '#059669', tint: '#ecfdf5' },
];

export const LegerPrintModal: React.FC<LegerPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  kelasId,
  kelasNama,
  tahunPelajaranId,
  semesterId,
  tahunPelajaranNama,
  semesterNama,
  waliKelasNama,
  waliKelasNip,
  initialLegerData,
  periodOptions = [],
  initialTarget = null,
}) => {
  const deskContainerRef = useRef<HTMLDivElement>(null);

  const [showLogoDaerah, setShowLogoDaerah] = useState<boolean>(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState<boolean>(true);
  const [showKopSurat, setShowKopSurat] = useState<boolean>(false);
  const [pageLayoutMode, setPageLayoutMode] = useState<'1_page' | '2_pages'>('1_page');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isPrintingPdf, setIsPrintingPdf] = useState<boolean>(false);
  const [showTtdDrawer, setShowTtdDrawer] = useState<boolean>(false);

  // Target periode Leger aktif di modal (mendukung perpindahan lintas TP/semester)
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    if (initialTarget?.key) {
      setSelectedPeriodKey(initialTarget.key);
    } else {
      const currentOpt =
        periodOptions.find((o) => o.isCurrent) ||
        periodOptions.find(
          (o) => o.kelasId === kelasId && o.tahunPelajaranId === tahunPelajaranId && o.semesterId === semesterId
        );
      setSelectedPeriodKey(currentOpt?.key || `${kelasId}::${tahunPelajaranId || ''}::${semesterId || ''}`);
    }
  }, [isOpen, initialTarget, periodOptions, kelasId, tahunPelajaranId, semesterId]);

  const activePeriod = useMemo<LegerPeriodOption | null>(() => {
    if (selectedPeriodKey) {
      const matched = periodOptions.find((o) => o.key === selectedPeriodKey);
      if (matched) return matched;
      if (initialTarget && initialTarget.key === selectedPeriodKey) return initialTarget;
    }
    return initialTarget || null;
  }, [selectedPeriodKey, periodOptions, initialTarget]);

  const effectiveKelasId = activePeriod?.kelasId || kelasId;
  const effectiveTpId = activePeriod?.tahunPelajaranId || tahunPelajaranId;
  const effectiveSemId = activePeriod?.semesterId || semesterId;
  const effectiveKelasNamaProp = activePeriod?.kelasNama || kelasNama;
  const effectiveTpNamaProp = activePeriod?.tahunPelajaranTahun || tahunPelajaranNama;
  const effectiveSemNamaProp = activePeriod?.semesterLabel || semesterNama;
  const isDefaultPeriod =
    effectiveKelasId === kelasId && effectiveTpId === tahunPelajaranId && effectiveSemId === semesterId;

  // Override penandatangan (kosong = otomatis pakai SSOT Struktur Organisasi / Rapor Settings)
  const [customWalasNama, setCustomWalasNama] = useState<string>('');
  const [customWalasNip, setCustomWalasNip] = useState<string>('');
  const [customKepsekNama, setCustomKepsekNama] = useState<string>('');
  const [customKepsekNip, setCustomKepsekNip] = useState<string>('');
  const [customKota, setCustomKota] = useState<string>('');
  const [customTanggal, setCustomTanggal] = useState<string>('');

  const { tenantInfo, rawSekolah } = usePrintHeaderData();

  const { data: fetchedLegerRes, isLoading: isLoadingLeger } = useQuery({
    queryKey: ['rapor-leger-print-modal', effectiveKelasId, effectiveTpId, effectiveSemId],
    queryFn: () =>
      raporApi.getLeger({
        kelas_id: effectiveKelasId,
        tahun_pelajaran_id: effectiveTpId!,
        semester_id: effectiveSemId!,
      }),
    enabled: isOpen && Boolean(effectiveKelasId && effectiveTpId && effectiveSemId),
    staleTime: 60 * 1000,
  });

  const { data: settingsRes } = useQuery({
    queryKey: ['rapor-settings', effectiveTpId, effectiveSemId],
    queryFn: () =>
      raporApi.getRaporSettings({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
      }),
    enabled: isOpen && Boolean(effectiveTpId),
    staleTime: 5 * 60 * 1000,
  });

  const legerData = useMemo(() => {
    const fetched = (fetchedLegerRes as any)?.data || fetchedLegerRes || null;
    if (fetched) return fetched;
    return isDefaultPeriod ? initialLegerData || null : null;
  }, [fetchedLegerRes, initialLegerData, isDefaultPeriod]);

  const settingsData = useMemo(() => {
    return (settingsRes as any)?.data || settingsRes || null;
  }, [settingsRes]);

  const tpText = effectiveTpNamaProp || legerData?.tahun_pelajaran?.tahun || '2025 / 2026';
  const semText = effectiveSemNamaProp || legerData?.semester?.nama_semester || 'Ganjil';
  const klsText = useMemo(() => {
    const candidates = [
      effectiveKelasNamaProp,
      legerData?.kelas?.nama_kelas,
      legerData?.students?.[0]?.kelas,
    ];
    const valid = candidates.find((c) => c && String(c).trim() && String(c).trim().toLowerCase() !== 'kelas');
    return valid ? String(valid).trim() : 'Kelas';
  }, [effectiveKelasNamaProp, legerData]);

  // Resolusi Titimangsa Resmi
  const defaultCity = useMemo(() => {
    return settingsData?.tempat_terbit || (rawSekolah as any)?.kota || (rawSekolah as any)?.kabupaten || 'Purwakarta';
  }, [settingsData?.tempat_terbit, rawSekolah]);

  const defaultTanggalStr = useMemo(() => {
    const isGenap = semText.toLowerCase().includes('genap') || semText.includes('2');
    const rawDate = isGenap
      ? settingsData?.tanggal_rapor_genap || settingsData?.tanggal_rapor
      : settingsData?.tanggal_rapor_ganjil || settingsData?.tanggal_rapor;
    if (rawDate) {
      return formatIndoDate(rawDate);
    }
    const matchYear = String(tpText || '').match(/^(\d{4})/);
    const startYear = matchYear ? parseInt(matchYear[1], 10) : new Date().getFullYear();
    const fallbackIso = isGenap ? `${startYear + 1}-06-24` : `${startYear}-12-22`;
    return formatIndoDate(fallbackIso);
  }, [semText, settingsData, tpText]);

  const effectiveKota = customKota.trim() || defaultCity;
  const effectiveTanggalStr = customTanggal.trim() || defaultTanggalStr;

  const signers = useDocumentSigners({
    kelasId: effectiveKelasId,
    tahunPelajaranId: effectiveTpId,
    semesterId: effectiveSemId,
    titimangsaCity: effectiveKota,
    titimangsaDate: effectiveTanggalStr,
  });

  // Reset state edit saat ganti kelas / periode
  useEffect(() => {
    setCustomWalasNama('');
    setCustomWalasNip('');
    setCustomKepsekNama('');
    setCustomKepsekNip('');
    setCustomKota('');
    setCustomTanggal('');
  }, [effectiveKelasId, effectiveTpId, effectiveSemId]);

  const mapelList: any[] = useMemo(() => legerData?.mapel_list || [], [legerData?.mapel_list]);
  const students: any[] = useMemo(() => legerData?.students || [], [legerData?.students]);

  const pages = useMemo(() => {
    if (pageLayoutMode === '1_page' || students.length <= 1) {
      return [students];
    }
    const mid = Math.ceil(students.length / 2);
    return [students.slice(0, mid), students.slice(mid)];
  }, [students, pageLayoutMode]);

  const effectiveRowsPerSheet = pageLayoutMode === '1_page' ? students.length : Math.ceil(students.length / 2);
  const isUltraDense = effectiveRowsPerSheet > 32;
  const isDense = effectiveRowsPerSheet > 22 && effectiveRowsPerSheet <= 32;

  const namaSekolah = tenantInfo?.name || (rawSekolah as any)?.nama || 'SMKN 1 PLERED';
  const fileBaseName = sanitizePdfFileName(`Leger_${klsText}_${tpText}_${semText}`).replace(/\.pdf$/i, '');

  const handleResetSigners = () => {
    setCustomWalasNama('');
    setCustomWalasNip('');
    setCustomKepsekNama('');
    setCustomKepsekNip('');
    setCustomKota('');
    setCustomTanggal('');
    toast.info('Penandatangan dikembalikan ke Struktur Organisasi resmi.');
  };

  // Resolved override objects untuk UniversalDocumentSignatures (mempertahankan fallback leger.walas bila SK struktur kosong)
  const effectiveWalasName =
    customWalasNama.trim() ||
    (signers.walas.isAssigned ? signers.walas.personName : '') ||
    legerData?.walas?.nama ||
    waliKelasNama ||
    signers.walas.personName;
  const effectiveWalasNip =
    customWalasNip.trim() ||
    (signers.walas.nip && signers.walas.nip !== '-' ? signers.walas.nip : '') ||
    legerData?.walas?.nip ||
    waliKelasNip ||
    signers.walas.nip;

  const effectiveKepsekName =
    customKepsekNama.trim() ||
    settingsData?.nama_kepsek ||
    signers.kepsek.personName;
  const effectiveKepsekNip =
    customKepsekNip.trim() ||
    settingsData?.nip_kepsek ||
    signers.kepsek.nip;

  // Engine Tunggal PDF Landscape (True WYSIWYG DOM Capture -> Fallback Vector jsPDF)
  const executeLegerPdfAction = async (mode: 'download' | 'print') => {
    if (isExporting || isPrintingPdf) return;
    if (mode === 'print') setIsPrintingPdf(true);
    else setIsExporting(true);

    const toastId = toast.loading(
      `${mode === 'print' ? 'Menyiapkan cetak' : 'Merender PDF'} Buku Leger Landscape (${pages.length} lembar)...`
    );
    try {
      try {
        const result = await capturePrintSheetsToPdfBlob(deskContainerRef.current, {
          orientation: 'landscape',
          fileName: fileBaseName,
          scale: 2.5,
        });
        const url = URL.createObjectURL(result.blob);
        if (mode === 'print') {
          toast.dismiss(toastId);
          printPdfBlobUrl(url, { fileName: result.fileName });
        } else {
          downloadPdfBlobUrl(url, result.fileName);
          toast.success('PDF Buku Leger (Landscape) berhasil diunduh!', { id: toastId });
        }
        return;
      } catch (captureErr) {
        console.warn('[LegerPrintModal] Engine 1 capture failed, falling back to Engine 2 vector PDF:', captureErr);
      }

      const fallback = await generateLegerPdf({
        kelasId: effectiveKelasId,
        tahunPelajaranId: effectiveTpId || '',
        semesterId: effectiveSemId || '',
        tahunPelajaranNama: tpText,
        semesterNama: semText,
        kelasNama: klsText,
      });
      if (mode === 'print') {
        toast.dismiss(toastId);
        printPdfBlobUrl(fallback.blobUrl, { fileName: fallback.filename });
      } else {
        downloadPdfBlobUrl(fallback.blobUrl, fallback.filename);
        toast.success('PDF Buku Leger (Vector Fallback) berhasil diunduh!', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err?.message || `Gagal ${mode === 'print' ? 'mencetak' : 'mengunduh'} PDF Buku Leger`, { id: toastId });
    } finally {
      if (mode === 'print') setIsPrintingPdf(false);
      else setIsExporting(false);
    }
  };

  const handleDownloadPdf = () => executeLegerPdfAction('download');
  const handlePrintPdf = () => executeLegerPdfAction('print');

  if (!isOpen) return null;

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Buku Leger Nilai • ${klsText}`}
      subtitle={`TP ${tpText} • Semester ${semText} (${students.length} Siswa, ${mapelList.length} Mapel)`}
      size="5xl"
      orientation="landscape"
      allowLogoToggles={showKopSurat}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      onPrint={handlePrintPdf}
      onDownloadPdf={handleDownloadPdf}
      printButtonText={isPrintingPdf ? 'Menyiapkan...' : 'Cetak Leger'}
      downloadPdfText={isExporting ? 'Merender PDF...' : 'Unduh PDF'}
      defaultWaFilename={fileBaseName}
      defaultWaCaption={`Berikut Buku Leger Nilai Kelas ${klsText} TP ${tpText} Semester ${semText}.`}
      extraActions={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPageLayoutMode((prev) => (prev === '1_page' ? '2_pages' : '1_page'))}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors',
              pageLayoutMode === '2_pages'
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
            )}
            title="Atur kepadatan halaman Leger (1 Lembar A4 utuh atau 2 Lembar lebih lega)"
          >
            <Layers size={13} />
            <span>{pageLayoutMode === '1_page' ? '1 Lembar' : '2 Lembar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKopSurat((prev) => !prev)}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors',
              showKopSurat
                ? 'bg-sky-50 border-sky-200 text-sky-700 dark:bg-sky-950/60 dark:border-sky-800 dark:text-sky-300'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
            )}
            title="Tampilkan atau sembunyikan Kop Surat Dinas Resmi di halaman 1"
          >
            <FileText size={13} />
            <span>Kop Resmi</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTtdDrawer((prev) => !prev)}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors',
              showTtdDrawer
                ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
            )}
            title="Edit sementara Nama/NIP Penandatangan dan Titimangsa"
          >
            <SlidersHorizontal size={13} />
            <span>Penandatangan</span>
          </button>
        </div>
      }
      subHeader={
        periodOptions.length > 1 || showTtdDrawer ? (
          <div className="space-y-2">
            {periodOptions.length > 1 && (
              <div className="w-full flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <CalendarRange className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Periode Leger (Lintas TP):
                  </span>
                  <select
                    aria-label="Pilih periode leger lintas tahun pelajaran"
                    value={activePeriod?.key || selectedPeriodKey}
                    onChange={(e) => setSelectedPeriodKey(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 cursor-pointer"
                  >
                    {periodOptions.some((o) => o.source === 'COHORT') && (
                      <optgroup label="Riwayat Rombel Ini (Lintas TP)">
                        {periodOptions
                          .filter((o) => o.source === 'COHORT')
                          .map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.semesterNumber ? `Smt ${opt.semesterNumber} (${opt.semesterLabel})` : opt.semesterNama} · TP {opt.tahunPelajaranTahun} · {opt.kelasNama}
                              {opt.isCurrent ? ' (Aktif)' : opt.siswaDinilaiCount > 0 ? ` (${opt.siswaDinilaiCount} siswa)` : ' (Kosong)'}
                            </option>
                          ))}
                      </optgroup>
                    )}
                    {periodOptions.some((o) => o.source === 'CLASS_ARCHIVE') && (
                      <optgroup label="Arsip Kelas Ini (TP Sebelumnya)">
                        {periodOptions
                          .filter((o) => o.source === 'CLASS_ARCHIVE')
                          .map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.semesterLabel} · TP {opt.tahunPelajaranTahun} · {opt.kelasNama} ({opt.siswaDinilaiCount} siswa)
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isLoadingLeger && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-semibold animate-pulse">
                      <Loader2 size={13} className="animate-spin" />
                      <span className="hidden sm:inline">Memuat leger...</span>
                    </div>
                  )}
                  <div className="text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 px-2.5 py-1 rounded-lg">
                    {klsText} • Sem {semText} • TP {tpText}
                  </div>
                </div>
              </div>
            )}

            {showTtdDrawer && (
              <div className="p-3 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                <div className="max-w-5xl mx-auto space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Penyesuaian Penandatangan &amp; Titimangsa (Kosongkan untuk nilai resmi Struktur)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResetSigners}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 cursor-pointer"
                      >
                        <RotateCcw size={12} />
                        <span>Reset Struktur</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowTtdDrawer(false)}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Tutup panel penandatangan"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                    <input
                      type="text"
                      value={customWalasNama}
                      onChange={(e) => setCustomWalasNama(e.target.value)}
                      placeholder={`Walas: ${effectiveWalasName}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={customWalasNip}
                      onChange={(e) => setCustomWalasNip(e.target.value)}
                      placeholder={`NIP Walas: ${effectiveWalasNip || '-'}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={customKepsekNama}
                      onChange={(e) => setCustomKepsekNama(e.target.value)}
                      placeholder={`Kepsek: ${effectiveKepsekName}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={customKepsekNip}
                      onChange={(e) => setCustomKepsekNip(e.target.value)}
                      placeholder={`NIP Kepsek: ${effectiveKepsekNip || '-'}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={customKota}
                      onChange={(e) => setCustomKota(e.target.value)}
                      placeholder={`Kota: ${defaultCity}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={customTanggal}
                      onChange={(e) => setCustomTanggal(e.target.value)}
                      placeholder={`Tgl: ${defaultTanggalStr}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : undefined
      }
    >
      <div ref={deskContainerRef} className="space-y-6">
        {isLoadingLeger && !legerData ? (
          <div className="w-[1123px] h-[794px] bg-white rounded-sm flex flex-col items-center justify-center gap-3 text-slate-500 shadow-2xl">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            <span className="text-sm font-semibold">Memuat data Buku Leger Nilai kelas {klsText}...</span>
          </div>
        ) : (
          pages.map((pageStudents, pageIdx) => {
            const startNumber = pageIdx === 0 ? 1 : (pages[0]?.length || 0) + 1;
            const isLastPage = pageIdx === pages.length - 1;
            const rowTextSize = isUltraDense
              ? 'text-[7.5px] leading-[1.15]'
              : isDense
              ? 'text-[8.5px] leading-tight'
              : 'text-[9.5px] leading-snug';
            const cellPy = isUltraDense ? 'py-[1.5px]' : isDense ? 'py-[2.5px]' : 'py-[3.5px]';

            return (
              <PrintDocumentSheet
                key={`leger-page-${pageIdx}`}
                orientation="landscape"
                pageNumber={pages.length > 1 ? pageIdx + 1 : undefined}
                totalPages={pages.length > 1 ? pages.length : undefined}
                footerText={`Buku Leger Nilai • ${klsText} • TP ${tpText} • Semester ${semText}`}
                className={cn(
                  'font-sans',
                  isUltraDense ? '!p-4 sm:!p-5' : isDense ? '!p-5 sm:!p-6' : '!p-6 sm:!p-7'
                )}
              >
                <div className="space-y-2.5">
                  {/* Kop Dinas Resmi (Opsional via tombol Kop Resmi) */}
                  {showKopSurat && pageIdx === 0 && (
                    <PrintHeader
                      variant="compact"
                      tenantInfo={tenantInfo}
                      showLogoDaerah={showLogoDaerah}
                      showLogoSekolah={showLogoSekolah}
                      showDivider={true}
                    />
                  )}

                  {/* Header Judul Leger Resmi + Badge Kelas Oranye di Kanan Atas */}
                  <div className="relative flex items-center justify-center min-h-[40px]">
                    <div className="text-center leading-tight">
                      <h2 className="text-[12px] font-black uppercase tracking-wide text-slate-900">
                        LEGER SEMESTER {semText.toUpperCase()}
                      </h2>
                      <div className="text-[11px] font-extrabold uppercase text-slate-900">
                        {namaSekolah.toUpperCase()}
                      </div>
                      <div className="text-[10px] font-bold uppercase text-slate-700">
                        TAHUN PELAJARAN {tpText.toUpperCase()}
                      </div>
                    </div>
                    <div className="absolute right-0 top-0.5 bg-orange-500 text-white font-black text-[13px] px-5 py-1.5 rounded-md shadow-2xs tracking-wide uppercase">
                      {klsText}
                    </div>
                  </div>

                  {/* Tabel Leger Landscape */}
                  <div className="w-full overflow-hidden">
                    <table className="w-full border-collapse table-fixed border border-slate-700">
                      <thead>
                        <tr className="h-[74px]">
                          <th className="w-[22px] border border-slate-700 bg-[#881337] text-white font-bold text-[8px] text-center">
                            NO
                          </th>
                          <th className="w-[155px] border border-slate-700 bg-[#881337] text-white font-bold text-[8.5px] text-center px-1">
                            NAMA
                          </th>
                          <th className="w-[46px] border border-slate-700 bg-[#881337] text-white font-bold text-[8px] text-center">
                            KELAS
                          </th>
                          <th className="w-[44px] border border-slate-700 bg-[#881337] text-white font-bold text-[7.5px] text-center">
                            SEMESTER
                          </th>

                          {mapelList.map((m, mIdx) => {
                            const palette = MAPEL_PALETTE[mIdx % MAPEL_PALETTE.length];
                            const shortTitle = getShortSubjectName(m.nama_mapel).toUpperCase();
                            const clippedTitle =
                              shortTitle.length > 15 ? shortTitle.substring(0, 14).trim() : shortTitle;
                            return (
                              <th
                                key={m.id || mIdx}
                                style={{ backgroundColor: palette.bg }}
                                className="border border-slate-700 text-white font-bold text-[7px] p-0.5 text-center align-middle"
                                title={m.nama_mapel}
                              >
                                <div className="flex items-center justify-center h-[68px] w-full overflow-hidden">
                                  <span
                                    style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                                    className="whitespace-nowrap tracking-tight leading-none"
                                  >
                                    {clippedTitle}
                                  </span>
                                </div>
                              </th>
                            );
                          })}

                          <th className="w-[56px] border border-slate-700 bg-[#374151] text-white font-bold text-[7px] text-center">
                            EKSKUL-1
                          </th>
                          <th className="w-[56px] border border-slate-700 bg-[#374151] text-white font-bold text-[7px] text-center">
                            EKSKUL-2
                          </th>

                          <th className="w-[21px] border border-slate-700 bg-[#374151] text-white font-bold text-[7px] p-0.5 text-center">
                            <div className="flex items-center justify-center h-[68px]">
                              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                                SAKIT
                              </span>
                            </div>
                          </th>
                          <th className="w-[21px] border border-slate-700 bg-[#374151] text-white font-bold text-[7px] p-0.5 text-center">
                            <div className="flex items-center justify-center h-[68px]">
                              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                                IZIN
                              </span>
                            </div>
                          </th>
                          <th className="w-[26px] border border-slate-700 bg-[#374151] text-white font-bold text-[6.5px] p-0.5 text-center leading-none">
                            <div className="flex items-center justify-center h-[68px]">
                              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }} className="text-center">
                                TANPA KET.
                              </span>
                            </div>
                          </th>

                          <th className="w-[40px] border border-slate-700 bg-[#f59e0b] text-white font-bold text-[7px] p-0.5 text-center">
                            <div className="flex items-center justify-center h-[68px]">
                              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                                JUMLAH
                              </span>
                            </div>
                          </th>
                          <th className="w-[34px] border border-slate-700 bg-[#f59e0b] text-white font-bold text-[7px] p-0.5 text-center">
                            <div className="flex items-center justify-center h-[68px]">
                              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                                RATA-RATA
                              </span>
                            </div>
                          </th>
                          <th className="w-[28px] border border-slate-700 bg-[#f59e0b] text-white font-bold text-[7px] p-0.5 text-center">
                            <div className="flex items-center justify-center h-[68px]">
                              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                                RANKING
                              </span>
                            </div>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageStudents.length === 0 ? (
                          <tr>
                            <td
                              colSpan={10 + mapelList.length}
                              className="border border-slate-600 py-6 text-center text-xs text-slate-500"
                            >
                              Belum ada data nilai siswa untuk kelas dan periode ini.
                            </td>
                          </tr>
                        ) : (
                          pageStudents.map((s, idx) => {
                            const absIdx = startNumber + idx - 1;
                            const rankVal = Number(s.rank || absIdx + 1);
                            const numTotal = students.length || 1;
                            const rankBgClass =
                              rankVal <= 10
                                ? 'bg-emerald-200/80'
                                : rankVal > Math.floor(numTotal * 0.7)
                                ? 'bg-rose-200/80'
                                : 'bg-amber-200/80';

                            return (
                              <tr key={s.id || absIdx} className={cn(rowTextSize, 'text-slate-900')}>
                                <td className={cn('border border-slate-600 text-center', cellPy)}>
                                  {absIdx + 1}
                                </td>
                                <td
                                  className={cn(
                                    'border border-slate-600 px-1.5 text-left font-medium truncate',
                                    cellPy
                                  )}
                                  title={s.nama_siswa}
                                >
                                  {s.nama_siswa || '-'}
                                </td>
                                <td className={cn('border border-slate-600 text-center truncate px-0.5', cellPy)}>
                                  {klsText}
                                </td>
                                <td className={cn('border border-slate-600 text-center truncate px-0.5', cellPy)}>
                                  {semText}
                                </td>

                                {mapelList.map((m, mIdx) => {
                                  const palette = MAPEL_PALETTE[mIdx % MAPEL_PALETTE.length];
                                  const rawScore = Number(s.grades?.[m.id]);
                                  const roundedScore =
                                    Number.isFinite(rawScore) && rawScore > 0 ? Math.round(rawScore) : null;
                                  const displayScore = roundedScore !== null ? roundedScore : '-';
                                  const kkmVal = Number((m as { kkm?: number }).kkm ?? 70);
                                  const isBelowKkm = roundedScore !== null && roundedScore < kkmVal;
                                  return (
                                    <td
                                      key={m.id || mIdx}
                                      style={{ backgroundColor: isBelowKkm ? '#fee2e2' : palette.tint }}
                                      className={cn(
                                        'border border-slate-600 text-center overflow-hidden whitespace-nowrap tabular-nums px-0.5',
                                        isBelowKkm ? 'font-extrabold text-rose-700' : 'font-medium',
                                        cellPy
                                      )}
                                      title={isBelowKkm ? `Belum Tuntas (KKM: ${kkmVal})` : `KKM: ${kkmVal}`}
                                    >
                                      {displayScore}
                                    </td>
                                  );
                                })}

                                <td className={cn('border border-slate-600 px-1 truncate text-left', cellPy)}>
                                  {s.ekskul_1 || ''}
                                </td>
                                <td className={cn('border border-slate-600 px-1 truncate text-left', cellPy)}>
                                  {s.ekskul_2 || ''}
                                </td>
                                <td className={cn('border border-slate-600 text-center overflow-hidden whitespace-nowrap tabular-nums', cellPy)}>
                                  {s.sakit || '-'}
                                </td>
                                <td className={cn('border border-slate-600 text-center overflow-hidden whitespace-nowrap tabular-nums', cellPy)}>
                                  {s.izin || '-'}
                                </td>
                                <td className={cn('border border-slate-600 text-center overflow-hidden whitespace-nowrap tabular-nums', cellPy)}>
                                  {s.alpa || '-'}
                                </td>
                                <td className={cn('border border-slate-600 bg-amber-50 text-center font-bold overflow-hidden whitespace-nowrap tabular-nums px-0.5', cellPy)}>
                                  {s.total !== undefined && s.total !== null && Number.isFinite(Number(s.total))
                                    ? Math.round(Number(s.total))
                                    : '-'}
                                </td>
                                <td className={cn('border border-slate-600 bg-amber-100/80 text-center font-bold overflow-hidden whitespace-nowrap tabular-nums px-0.5', cellPy)}>
                                  {s.rata_rata !== undefined && s.rata_rata !== null && Number.isFinite(Number(s.rata_rata))
                                    ? Math.round(Number(s.rata_rata))
                                    : '-'}
                                </td>
                                <td className={cn('border border-slate-600 text-center font-bold overflow-hidden whitespace-nowrap tabular-nums px-0.5', cellPy, rankBgClass)}>
                                  {rankVal}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Blok Tanda Tangan Resmi (UniversalDocumentSignatures + useDocumentSigners) */}
                {isLastPage && (
                  <div className="pt-2">
                    <UniversalDocumentSignatures
                      layout="dual_kepsek_walas"
                      kelasId={kelasId}
                      tahunPelajaranId={tahunPelajaranId}
                      semesterId={semesterId}
                      titimangsaCity={effectiveKota}
                      titimangsaDate={effectiveTanggalStr}
                      spacingHeightMm={isUltraDense ? 10 : isDense ? 13 : 16}
                      fontFamilyClass="font-sans"
                      overrideSignerLeft={{
                        personName: effectiveKepsekName,
                        nip: effectiveKepsekNip,
                        headerPrefix: 'Mengetahui,',
                      }}
                      overrideSignerRight={{
                        personName: effectiveWalasName,
                        nip: effectiveWalasNip,
                        topDate: `${effectiveKota}, ${effectiveTanggalStr}`,
                      }}
                    />
                  </div>
                )}
              </PrintDocumentSheet>
            );
          })
        )}
      </div>
    </UniversalDocumentModal>
  );
});

LegerPrintModal.displayName = 'LegerPrintModal';
