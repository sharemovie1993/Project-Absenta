import React, { useState, useMemo, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  UniversalDocumentSignatures,
  usePrintHeaderData,
  normalizeStudentIdentity,
} from '@/components/ui/PrintHeader';
import { raporApi } from '@/api/rapor.api';
import { generateRaporPdf, generateRaporPdfFromData, generateRaporKelasBatchPdf } from '@/utils/print/rapor/renderRaporCk';
import { printPdfBlobUrl, downloadPdfBlobUrl } from '@/utils/print/printPdfBlob';
import { toast } from 'react-hot-toast';
import {
  formatEkskulKeterangan,
  formatKokurikulerParts,
  getMapelCanonicalPriority,
  pruneRaporEkskulList,
  resolveCapaianKompetensi,
} from '@/utils/print/rapor/raporShared';
import { isPklRaporMapel, resolveRaporKelompok } from '@/utils/print/rapor/raporKelompok';
import { Loader2, CalendarRange, Lock } from 'lucide-react';
import type { LegerStudent, SemesterDocumentOption } from '../../../types/cetakRapor.types';
import { RaporHeaderMetadata } from './RaporHeaderMetadata';

/** Padding vertikal sel mapel CK1 — ikut menyusut bersama skala auto-fit (--ck1s). */
const CK1_CELL_PAD: React.CSSProperties = {
  paddingTop: 'calc(1.8mm * var(--ck1s, 1))',
  paddingBottom: 'calc(1.8mm * var(--ck1s, 1))',
};

/** Tinggi area konten CK1 = A4 (297mm) dikurangi padding atas+bawah (14mm + 14mm). */
const CK1_AVAILABLE_HEIGHT_PX = ((297 - 28) * 96) / 25.4;

/**
 * CK1 WAJIB 1 HALAMAN — Auto-fit container.
 * Mengukur tinggi natural konten lembar 1; bila melebihi area A4, variabel CSS --ck1s
 * (skala font + padding tabel nilai) diperkecil via binary search sampai muat,
 * seberapa panjang pun teks Capaian Kompetensi.
 */
const Ck1AutoFit: React.FC<{ fitKey: string; children: React.ReactNode }> = ({ fitKey, children }) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fitsAt = (s: number) => {
      el.style.setProperty('--ck1s', String(s));
      return el.offsetHeight <= CK1_AVAILABLE_HEIGHT_PX;
    };
    const runFit = () => {
      if (fitsAt(1)) return;
      let lo = 0.25;
      let hi = 1;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if (fitsAt(mid)) lo = mid;
        else hi = mid;
      }
      fitsAt(lo);
    };
    runFit();
    // Ulangi setelah web font selesai dimuat (metrik teks bisa berubah)
    let cancelled = false;
    (document as any).fonts?.ready?.then(() => {
      if (!cancelled) runFit();
    });
    return () => {
      cancelled = true;
    };
  }, [fitKey]);

  return (
    <div ref={ref} style={{ ['--ck1s' as any]: 1 }}>
      {children}
    </div>
  );
};

export interface RaporSemesterPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedStudent: LegerStudent | null;
  students?: LegerStudent[];
  onSelectStudent?: (student: LegerStudent) => void;
  initialTahunPelajaranId?: string;
  initialSemesterId?: string;
  tahunPelajaranNama?: string;
  semesterNama?: string;
  isJenjangSmk?: boolean;
  kelasId?: string;
  externalRaporData?: any;
  externalSettingsData?: any;
  externalSekolah?: any;
  externalTenantInfo?: any;
  watermarkText?: string;
  allowDownloadPdf?: boolean;
  allowOfficialPrint?: boolean;
}

export const RaporSemesterPrintModal: React.FC<RaporSemesterPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  selectedStudent,
  students = [],
  onSelectStudent,
  initialTahunPelajaranId = '',
  initialSemesterId = '',
  tahunPelajaranNama = '',
  semesterNama = '',
  isJenjangSmk = true,
  kelasId,
  externalRaporData,
  externalSettingsData,
  externalSekolah,
  externalTenantInfo,
  watermarkText,
  allowDownloadPdf = true,
  allowOfficialPrint = true,
}) => {
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrintingPdf, setIsPrintingPdf] = useState(false);
  const [isBatchExporting, setIsBatchExporting] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState('');

  // Active Semester & TP selector state (Mendukung pemilihan Semester 1 - 6)
  const [activeTpId, setActiveTpId] = useState<string>(initialTahunPelajaranId);
  const [activeSemId, setActiveSemId] = useState<string>(initialSemesterId);

  // Sinkronisasi saat modal dibuka atau student berubah
  useEffect(() => {
    if (isOpen) {
      setActiveTpId(initialTahunPelajaranId);
      setActiveSemId(initialSemesterId);
    }
  }, [isOpen, initialTahunPelajaranId, initialSemesterId]);

  const hasExternalData = Boolean(externalRaporData);

  // Data Sekolah & Tenant Header (skip staf fetch bila memakai payload external/parent)
  const { tenantInfo, rawSekolah } = usePrintHeaderData(externalTenantInfo, {
    skipFetch: hasExternalData,
  });

  const siswaId = selectedStudent?.id;

  // 1. Fetch Detail Rapor Semester Aktif
  const { data: raporRes, isLoading: isLoadingRapor } = useQuery({
    queryKey: ['rapor-detail-semester', siswaId, activeTpId, activeSemId],
    queryFn: () =>
      raporApi.getRaporDetail({
        siswa_id: siswaId!,
        tahun_pelajaran_id: activeTpId,
        semester_id: activeSemId,
      }),
    enabled: !hasExternalData && isOpen && Boolean(siswaId && activeTpId && activeSemId),
    staleTime: 60 * 1000,
  });

  // 2. Fetch Rapor Settings (Tempat terbit, tanggal rapor, nama kepsek)
  const { data: settingsRes } = useQuery({
    queryKey: ['rapor-settings-semester', activeTpId, activeSemId],
    queryFn: () =>
      raporApi.getRaporSettings({
        tahun_pelajaran_id: activeTpId,
        semester_id: activeSemId,
      }),
    enabled: !hasExternalData && isOpen && Boolean(activeTpId && activeSemId),
    staleTime: 5 * 60 * 1000,
  });

  const raporData = useMemo(() => {
    return externalRaporData || (raporRes as any)?.data || raporRes || null;
  }, [externalRaporData, raporRes]);

  const settingsData = useMemo(() => {
    return externalSettingsData || externalRaporData?.rapor_settings || (settingsRes as any)?.data || settingsRes || null;
  }, [externalSettingsData, externalRaporData, settingsRes]);

  const resolvedKelasId =
    kelasId ||
    raporData?.siswa?.kelas_id ||
    raporData?.kelas_id ||
    (selectedStudent as any)?.kelas_id ||
    '';

  const { data: readinessRes } = useQuery({
    queryKey: ['rapor-print-readiness', resolvedKelasId, activeTpId, activeSemId],
    queryFn: () =>
      raporApi.getPrintReadiness({
        kelas_id: resolvedKelasId,
        tahun_pelajaran_id: activeTpId,
        semester_id: activeSemId,
      }),
    enabled: !hasExternalData && isOpen && Boolean(resolvedKelasId && activeTpId && activeSemId),
    staleTime: 30 * 1000,
  });
  const readinessData = readinessRes?.data || null;
  const effectiveAllowPrint = allowOfficialPrint && (readinessData ? readinessData.allow_official_print : true);
  const effectiveWatermark =
    watermarkText || (!effectiveAllowPrint ? 'PRATINJAU DRAFT — BELUM SIAP CETAK RESMI' : undefined);

  const effectiveSekolah = externalSekolah || rawSekolah;
  const effectiveTenantInfo = externalTenantInfo || tenantInfo;

  // Riwayat semester yang tersedia untuk siswa ini (Semester 1 - 6)
  const semesterOptions: SemesterDocumentOption[] = useMemo(() => {
    if (!selectedStudent?.riwayat_semester || selectedStudent.riwayat_semester.length === 0) {
      return [];
    }
    return selectedStudent.riwayat_semester;
  }, [selectedStudent]);

  const activeOption = useMemo(() => {
    return semesterOptions.find(
      (opt) => opt.tahunPelajaranId === activeTpId && opt.semesterId === activeSemId
    );
  }, [semesterOptions, activeTpId, activeSemId]);

  // Semester & Tahun Pelajaran Info (SSOT dari Rapor Detail / Active Option / Props)
  const effectiveSemesterNama =
    (raporData?.semester?.nama_semester || '').trim() ||
    activeOption?.semesterNama ||
    semesterNama ||
    (raporData?.is_genap ? 'Genap' : 'Ganjil');

  const effectiveTahunPelajaranNama =
    (raporData?.tahun_pelajaran?.tahun || '').trim() ||
    activeOption?.tahunPelajaranTahun ||
    tahunPelajaranNama ||
    '2025 / 2026';

  // Deteksi Era Kurikulum (Legacy: 2024/2025 ke belakang; Modern: 2025/2026 ke atas)
  const matchYear = String(effectiveTahunPelajaranNama || '').match(/([12]\d{3})/);
  const startYear = matchYear ? parseInt(matchYear[1], 10) : 2025;
  const isLegacyEra = startYear < 2025;

  // Index siswa untuk navigasi batch
  const currentIndex = useMemo(() => {
    if (!selectedStudent || students.length === 0) return 0;
    const idx = students.findIndex((s) => s.id === selectedStudent.id);
    return idx >= 0 ? idx : 0;
  }, [students, selectedStudent]);

  const handlePrevBatch = useCallback(() => {
    if (currentIndex > 0 && onSelectStudent) {
      onSelectStudent(students[currentIndex - 1]);
    }
  }, [currentIndex, students, onSelectStudent]);

  const handleNextBatch = useCallback(() => {
    if (currentIndex < students.length - 1 && onSelectStudent) {
      onSelectStudent(students[currentIndex + 1]);
    }
  }, [currentIndex, students, onSelectStudent]);

  // Engine Tunggal PDF True WYSIWYG (dipakai identik oleh Cetak & Unduh PDF)
  const executeSingleRaporPdf = useCallback(
    async (mode: 'download' | 'print') => {
      if (!siswaId || !activeTpId || !activeSemId || isExportingPdf || isPrintingPdf) return;
      if (mode === 'print') setIsPrintingPdf(true);
      else setIsExportingPdf(true);

      try {
        const { blobUrl, filename } = hasExternalData
          ? generateRaporPdfFromData({
              data: raporData,
              sekolah: effectiveSekolah,
              tenantInfo: effectiveTenantInfo,
              raporSettings: settingsData,
              tahunPelajaranNama: effectiveTahunPelajaranNama,
              semesterNama: effectiveSemesterNama,
              watermarkText: effectiveWatermark,
            })
          : await generateRaporPdf({
              siswaId,
              tahunPelajaranId: activeTpId,
              semesterId: activeSemId,
              tahunPelajaranNama: effectiveTahunPelajaranNama,
              semesterNama: effectiveSemesterNama,
            });

        if (mode === 'print') {
          printPdfBlobUrl(blobUrl, { fileName: filename });
        } else {
          downloadPdfBlobUrl(blobUrl, filename);
        }
      } catch (err) {
        console.error(`[RaporSemesterPrintModal] Gagal ${mode === 'print' ? 'mencetak' : 'mengunduh'} PDF:`, err);
        toast.error(`Gagal menyiapkan PDF rapor untuk ${mode === 'print' ? 'dicetak' : 'diunduh'}.`);
      } finally {
        if (mode === 'print') setIsPrintingPdf(false);
        else setIsExportingPdf(false);
      }
    },
    [
      siswaId,
      activeTpId,
      activeSemId,
      hasExternalData,
      raporData,
      effectiveSekolah,
      effectiveTenantInfo,
      settingsData,
      effectiveTahunPelajaranNama,
      effectiveSemesterNama,
      effectiveWatermark,
      isExportingPdf,
      isPrintingPdf,
    ]
  );

  const handleDownloadPdf = useCallback(() => executeSingleRaporPdf('download'), [executeSingleRaporPdf]);
  const handlePrintPdf = useCallback(() => executeSingleRaporPdf('print'), [executeSingleRaporPdf]);

  const handleDownloadBatchPdf = useCallback(async () => {
    if (!students.length || !activeTpId || !activeSemId || isBatchExporting) return;
    setIsBatchExporting(true);
    setBatchProgressText(`Menyusun 0/${students.length}...`);
    try {
      const kelasNama =
        (selectedStudent as any)?.kelas ||
        (selectedStudent as any)?.nama_kelas ||
        (selectedStudent as any)?.kelas_nama ||
        'Sekelas';
      const { blobUrl, filename } = await generateRaporKelasBatchPdf({
        students,
        tahunPelajaranId: activeTpId,
        semesterId: activeSemId,
        tahunPelajaranNama: effectiveTahunPelajaranNama,
        semesterNama: effectiveSemesterNama,
        kelasNama,
        onProgress: (curr, total) => setBatchProgressText(`Menyusun ${curr}/${total}...`),
      });
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.open(blobUrl, '_blank');
      toast.success(`PDF Rapor Semester Sekelas (${students.length} siswa) siap dicetak!`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyusun PDF Rapor Semester sekelas.');
    } finally {
      setIsBatchExporting(false);
      setBatchProgressText('');
    }
  }, [students, selectedStudent, activeTpId, activeSemId, effectiveTahunPelajaranNama, effectiveSemesterNama, isBatchExporting]);

  // Metadata Siswa (Universal Academic Identity Engine) - Diposisikan sebelum early return mematuhi Rules of Hooks
  const normalizedStudent = useMemo(
    () => normalizeStudentIdentity(raporData?.siswa || selectedStudent || {}),
    [raporData?.siswa, selectedStudent]
  );

  if (!isOpen || !selectedStudent) return null;
  const siswa = raporData?.siswa || selectedStudent || {};
  const namaSiswa = (normalizedStudent.nama || '-').toUpperCase();
  const nis = normalizedStudent.nis || '-';
  const nisn = normalizedStudent.nisn || '-';
  const namaSekolah = (effectiveSekolah?.nama || effectiveTenantInfo?.name || 'SEKOLAH').toUpperCase();
  const alamatSekolah = effectiveSekolah?.alamat || effectiveTenantInfo?.address || '-';

  const resolveNonDash = (...values: Array<string | undefined | null>): string => {
    for (const v of values) {
      if (v && v.trim() !== '' && v.trim() !== '-') return v.trim();
    }
    return '-';
  };

  const rawSiswa = raporData?.siswa || selectedStudent || {};

  const bidangKeahlian = resolveNonDash(
    normalizedStudent.bidangKeahlian,
    (rawSiswa as any)?.bidang_keahlian,
    effectiveTenantInfo?.bidang_keahlian,
    'Teknologi Manufaktur dan Rekayasa'
  );
  const programKeahlian = resolveNonDash(
    normalizedStudent.programKeahlian,
    (rawSiswa as any)?.program_keahlian,
    effectiveTenantInfo?.program_keahlian,
    'Teknik Elektronika'
  );
  const konsentrasiKeahlian = resolveNonDash(
    normalizedStudent.konsentrasiKeahlian,
    normalizedStudent.namaJurusan,
    (rawSiswa as any)?.konsentrasi_keahlian,
    programKeahlian
  );

  const kelas = resolveNonDash(
    normalizedStudent.namaKelas,
    (rawSiswa as any)?.kelas,
    (rawSiswa as any)?.nama_kelas,
    selectedStudent?.nama_kelas
  );
  const tingkatNum = Number(normalizedStudent.tingkat || 10);
  const fase = tingkatNum <= 10 ? 'E' : 'F';

  const isGenap = Boolean(
    raporData?.is_genap ||
    raporData?.semester?.is_genap ||
    effectiveSemesterNama.toLowerCase().includes('genap') ||
    effectiveSemesterNama.includes('2')
  );

  const showKokurikuler = settingsData?.tampilkan_kokurikuler !== undefined
    ? Boolean(settingsData.tampilkan_kokurikuler)
    : (raporData?.tampilkan_kokurikuler !== undefined ? Boolean(raporData.tampilkan_kokurikuler) : startYear >= 2025);

  // Grouping Mata Pelajaran Sesuai Standar Kurikulum Merdeka & Pengaturan Rapor
  const listNilai: any[] = (raporData?.nilai_akademik || []).filter(
    (m: any) => m.is_active !== false && !isPklRaporMapel(m.mapel_name, m.mapel_code)
  );
  const groupedMapel = new Map<string, any[]>();

  listNilai.forEach((m: any) => {
    // SSOT: kelompok_mapel dari Pengaturan Rapor selalu diutamakan (lihat raporKelompok.ts)
    const groupCategory = resolveRaporKelompok(isLegacyEra, m.kelompok_mapel, m.mapel_name, isJenjangSmk);

    if (!groupedMapel.has(groupCategory)) {
      groupedMapel.set(groupCategory, []);
    }
    groupedMapel.get(groupCategory)!.push(m);
  });

  // Kunci auto-fit CK1: berubah bila data/teks yang memengaruhi tinggi tabel berubah
  const ck1FitKey =
    JSON.stringify(
      listNilai.map((m: any) => [m.mapel_name, m.nilai_akhir, m.kelompok_mapel, m.urutan, m.capaian_kompetensi, m.deskripsi])
    ) + `|${isLegacyEra}|${namaSiswa}|${effectiveSemesterNama}|${effectiveTahunPelajaranNama}`;

  const standardOrder = isLegacyEra
    ? ['Kelompok Umum', 'Kelompok Kejuruan']
    : ['Mata Pelajaran Umum', 'Mata Pelajaran Kejuruan', 'Mata Pelajaran Pilihan', 'Muatan Lokal'];

  const activeGroups = standardOrder.filter((grp) => (groupedMapel.get(grp) || []).length > 0);
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  // Data Ekstrakurikuler
  const ekskulList: any[] = pruneRaporEkskulList(raporData?.ekskul, 4);
  const absensi = raporData?.absensi || {};
  const catatanWali = raporData?.catatan_wali || 'Pertahankan prestasi akademik dan terus kembangkan potensi diri dengan penuh disiplin serta semangat pantang menyerah.';
  const catatanKokurikuler = raporData?.catatan_kokurikuler ||
    'Peserta didik menunjukkan sikap disiplin dan tanggung jawab (Mandiri), mampu bekerja sama dan saling menghargai (Gotong Royong), serta menerapkan nilai-nilai akhlak mulia dalam kegiatan sekolah (Beriman dan Bertakwa kepada Tuhan YME serta Berakhlak Mulia).';

  // Keputusan Kenaikan Kelas (Semester Genap)
  const rawKeputusan = (raporData?.keputusan_transisi || '').trim().toUpperCase();
  const isMenetap = rawKeputusan === 'MENETAP' || rawKeputusan === 'TINGGAL';
  const targetNext = tingkatNum === 10 ? 'XI (Sebelas)' : tingkatNum === 11 ? 'XII (Dua Belas)' : 'Lulus';
  const curKelas = tingkatNum === 10 ? 'X (Sepuluh)' : tingkatNum === 11 ? 'XI (Sebelas)' : String(tingkatNum);
  const textNaik = tingkatNum >= 12 ? 'Lulus' : `Naik ke kelas ${targetNext}`;
  const textTinggal = tingkatNum >= 12 ? 'Tidak Lulus' : `Tinggal di kelas ${curKelas}`;

  // Pejabat & Tanggal Cetak
  const kota = settingsData?.tempat_terbit || (effectiveSekolah as any)?.kota || effectiveTenantInfo?.city || 'Purwakarta';
  let effectiveDateVal = isGenap ? settingsData?.tanggal_rapor_genap : settingsData?.tanggal_rapor_ganjil;
  if (!effectiveDateVal) effectiveDateVal = settingsData?.tanggal_rapor;
  if (!effectiveDateVal) effectiveDateVal = isGenap ? `${startYear + 1}-06-24` : `${startYear}-12-22`;

  const dateParts = String(effectiveDateVal).split('-');
  let dateStr = '';
  if (dateParts.length === 3) {
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    dateStr = `${parseInt(dateParts[2], 10)} ${months[parseInt(dateParts[1], 10) - 1]} ${dateParts[0]}`;
  } else {
    dateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  const kepalaSekolahNama = settingsData?.kepsek_nama || (effectiveSekolah as any)?.kepala_sekolah || effectiveTenantInfo?.kepala_sekolah || 'WAHYU TAMIMBARKAH, S.Pd.';
  const kepalaSekolahNip = settingsData?.kepsek_nip || (effectiveSekolah as any)?.nip_kepala_sekolah || effectiveTenantInfo?.nip_kepala_sekolah || '197111022008011001';
  const waliKelasNama = raporData?.wali_kelas_nama || '......................................................';
  const rawWalasNip = raporData?.wali_kelas_nip || '';
  const waliKelasNip = rawWalasNip && rawWalasNip !== '-' ? rawWalasNip : '';

  // Subtitle Modal
  const modalSubtitle = `${namaSiswa} (NIS: ${nis}) • ${kelas} • ${effectiveSemesterNama} ${effectiveTahunPelajaranNama}`;

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pratinjau Rapor Semester (Laporan Hasil Belajar CK1 & CK2)"
      subtitle={modalSubtitle}
      orientation="portrait"
      allowLogoToggles={false}
      batchTotal={students.length}
      batchCurrentIndex={currentIndex}
      onPrevBatch={currentIndex > 0 ? handlePrevBatch : undefined}
      onNextBatch={currentIndex < students.length - 1 ? handleNextBatch : undefined}
      onPrint={effectiveAllowPrint ? handlePrintPdf : undefined}
      printButtonText={isPrintingPdf ? 'Menyiapkan...' : 'Cetak'}
      onDownloadPdf={effectiveAllowPrint && allowDownloadPdf ? handleDownloadPdf : undefined}
      downloadPdfText={isExportingPdf ? 'Menyusun PDF...' : 'Unduh PDF'}
      onDownloadBatchPdf={effectiveAllowPrint && students.length > 1 ? handleDownloadBatchPdf : undefined}
      isBatchDownloading={isBatchExporting}
      batchDownloadButtonText={batchProgressText || `Cetak Sekaligus (${students.length})`}
      size="5xl"
      subHeader={
        semesterOptions.length > 0 || !effectiveAllowPrint ? (
          <div className="w-full space-y-2">
            {!effectiveAllowPrint && (
              <div className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>Mode Pratinjau Draft:</strong> Cetak resmi, Unduh PDF, dan Cetak Sekaligus dikunci sampai modul berikut dikunci:{' '}
                  <span className="font-semibold">
                    {readinessData?.blocking_reasons?.join(' • ') || 'Belum memenuhi syarat cetak resmi'}
                  </span>
                </span>
              </div>
            )}
            {semesterOptions.length > 0 && (
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <CalendarRange className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Pilih Semester:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {semesterOptions.map((opt) => {
                  const isActive = opt.tahunPelajaranId === activeTpId && opt.semesterId === activeSemId;
                  return (
                    <button
                      key={`opt-sem-${opt.semesterId}`}
                      type="button"
                      onClick={() => {
                        setActiveTpId(opt.tahunPelajaranId);
                        setActiveSemId(opt.semesterId);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                        isActive
                          ? 'bg-indigo-600 text-white shadow-xs scale-[1.02]'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                      }`}
                    >
                      <span>Smt {opt.semesterNumber}</span>
                      <span className={`text-[10px] font-normal ${isActive ? 'text-indigo-100' : 'text-slate-400'}`}>
                        ({opt.kelasTingkat})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isLoadingRapor && (
                <div className="flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 font-semibold animate-pulse">
                  <Loader2 size={13} className="animate-spin" />
                  <span className="hidden sm:inline">Memuat nilai...</span>
                </div>
              )}
              <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 px-2.5 py-1 rounded-lg">
                {effectiveSemesterNama} • {effectiveTahunPelajaranNama}
              </div>
            </div>
          </div>
            )}
          </div>
        ) : null
      }
    >
      <div className="flex flex-col gap-10 items-center w-full py-2 print:py-0 print:gap-0">
        {/* ═════════════════════════════════════════════════════════════ */}
        {/* LEMBAR 1: LAPORAN HASIL BELAJAR (NILAI AKADEMIK CK1)          */}
        {/* ═════════════════════════════════════════════════════════════ */}
        <PrintDocumentSheet
          orientation="portrait"
          style={{ padding: '14mm 15mm 14mm 15mm', height: '297mm', maxHeight: '297mm', overflow: 'hidden' }}
          className="relative bg-white text-black font-sans select-none border-none shadow-2xl print:shadow-none print:m-0"
        >
          {effectiveWatermark && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-20"
            >
              <span className="-rotate-30 text-2xl font-black tracking-[0.22em] uppercase text-slate-500/15 text-center px-6">
                {effectiveWatermark}
              </span>
            </div>
          )}
          <div className="w-full h-full flex flex-col justify-between text-black font-sans">
            <Ck1AutoFit fitKey={ck1FitKey}>
              {/* Header Metadata Reusable Subkomponen (Page 1) */}
              <RaporHeaderMetadata
                pageMode="page1"
                namaSiswa={namaSiswa}
                nis={nis}
                nisn={nisn}
                kelas={kelas}
                fase={fase}
                namaSekolah={namaSekolah}
                alamatSekolah={alamatSekolah}
                effectiveSemesterNama={effectiveSemesterNama}
                effectiveTahunPelajaranNama={effectiveTahunPelajaranNama}
                isJenjangSmk={isJenjangSmk}
                bidangKeahlian={bidangKeahlian}
                programKeahlian={programKeahlian}
                konsentrasiKeahlian={konsentrasiKeahlian}
                isLegacyEra={isLegacyEra}
              />

              {/* Table Nilai Akademik */}
              <div className="w-full">
                <table
                  className="w-full table-fixed border-collapse border border-black leading-[1.3] text-black"
                  style={{ fontSize: 'calc(7.8pt * var(--ck1s, 1))' }}
                >
                  <colgroup>
                    <col className="w-[10mm]" />
                    <col className="w-[56mm]" />
                    <col className="w-[16mm]" />
                    <col className="w-[98mm]" />
                  </colgroup>
                  <thead>
                    <tr className={`${isLegacyEra ? 'bg-[#b3d7a4]' : 'bg-[#cdcdcd]'} border-b border-black font-bold`}>
                      <th className="py-[2mm] text-center border-r border-black align-middle text-black font-bold">No</th>
                      <th className="py-[2mm] px-[2.5mm] text-center border-r border-black align-middle text-black font-bold">Mata Pelajaran</th>
                      <th className="py-[2mm] text-center border-r border-black align-middle text-black font-bold">
                        {isLegacyEra ? 'Nilai Akhir' : 'Nilai'}
                      </th>
                      <th className="py-[2mm] px-[2.5mm] text-center align-middle text-black font-bold">Capaian Kompetensi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeGroups.map((grpName, grpIdx) => {
                      const items = groupedMapel.get(grpName) || [];
                      items.sort((a, b) => {
                        const uA = typeof a.urutan === 'number' && a.urutan > 0 ? a.urutan : 999;
                        const uB = typeof b.urutan === 'number' && b.urutan > 0 ? b.urutan : 999;
                        if (uA !== uB) return uA - uB;
                        const pA = getMapelCanonicalPriority(a.mapel_name || '', grpName, isJenjangSmk ? 'SMK' : 'SMA', a.urutan);
                        const pB = getMapelCanonicalPriority(b.mapel_name || '', grpName, isJenjangSmk ? 'SMK' : 'SMA', b.urutan);
                        if (pA !== pB) return pA - pB;
                        return (a.mapel_name || '').localeCompare(b.mapel_name || '');
                      });

                      const letterPrefix = letters[grpIdx] ? `${letters[grpIdx]}. ` : '';

                      return (
                        <React.Fragment key={`grp-${grpIdx}`}>
                          {/* Sub Header Kelompok Mapel */}
                          <tr className="bg-white border-t border-b border-black">
                            <td
                              colSpan={4}
                              className="px-[2.5mm] font-bold text-left text-black"
                              style={{ fontSize: 'calc(8.5pt * var(--ck1s, 1))', paddingTop: 'calc(1.5mm * var(--ck1s, 1))', paddingBottom: 'calc(1.5mm * var(--ck1s, 1))' }}
                            >
                              {letterPrefix}{grpName}
                            </td>
                          </tr>

                          {/* Baris Mapel */}
                          {items.map((m: any, mIdx: number) => {
                            const hasScore = (m.nilai_akhir && m.nilai_akhir > 0) || (m.nilai_components && m.nilai_components.length > 0);
                            const score = hasScore ? m.nilai_akhir : '-';
                            const { text: capText, isFallback: isCapFallback } = resolveCapaianKompetensi(
                              m,
                              score,
                              (settingsData as any)?.cp_prefix_config
                            );
                            const kktp = Number(m.kkm) > 0 ? Number(m.kkm) : 70;
                            const isBelowKktp = hasScore && Number(m.nilai_akhir) < kktp;

                            return (
                              <tr key={`mapel-${mIdx}`} className="border-b border-black">
                                <td className="text-center align-middle border-r border-black" style={CK1_CELL_PAD}>
                                  {mIdx + 1}
                                </td>
                                <td className="px-[2.5mm] text-left align-middle border-r border-black font-normal" style={CK1_CELL_PAD}>
                                  {m.mapel_name || '-'}
                                </td>
                                <td className={`text-center align-middle border-r border-black font-bold ${!hasScore || isBelowKktp ? 'text-red-600' : ''} ${!hasScore ? 'italic' : ''}`} style={CK1_CELL_PAD}>
                                  {score}
                                </td>
                                <td className={`px-[2.5mm] text-left align-middle font-normal text-justify ${isCapFallback ? 'text-red-600 font-semibold italic' : 'text-black'}`} style={CK1_CELL_PAD}>
                                  {capText}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Ck1AutoFit>
          </div>
        </PrintDocumentSheet>

        {/* ═════════════════════════════════════════════════════════════ */}
        {/* LEMBAR 2: EKSTRAKURIKULER, PRESENSI & TTD (CK2)               */}
        {/* ═════════════════════════════════════════════════════════════ */}
        <PrintDocumentSheet
          orientation="portrait"
          style={{ padding: '11mm 15mm 11mm 15mm' }}
          className="relative bg-white text-black font-sans select-none border-none shadow-2xl print:shadow-none print:m-0"
        >
          {effectiveWatermark && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-20"
            >
              <span className="-rotate-30 text-2xl font-black tracking-[0.22em] uppercase text-slate-500/15 text-center px-6">
                {effectiveWatermark}
              </span>
            </div>
          )}
          <div className={`w-full h-full flex flex-col ${isLegacyEra ? 'justify-start' : 'justify-between'} text-black font-sans`}>
            <Ck1AutoFit fitKey={`${ck1FitKey}-p2-${ekskulList.length}`}>
            <div>
              {/* Header Metadata Reusable Subkomponen (Page 2) */}
              <RaporHeaderMetadata
                pageMode="page2"
                namaSiswa={namaSiswa}
                nis={nis}
                nisn={nisn}
                kelas={kelas}
                fase={fase}
                namaSekolah={namaSekolah}
                alamatSekolah={alamatSekolah}
                effectiveSemesterNama={effectiveSemesterNama}
                effectiveTahunPelajaranNama={effectiveTahunPelajaranNama}
              />

              {/* Section II: KOKURIKULER (Hanya jika tampilkan_kokurikuler aktif) */}
              {showKokurikuler && (() => {
                const kokuParts = formatKokurikulerParts(catatanKokurikuler);
                return (
                  <div className="mb-[2.5mm]">
                    <div className="font-bold text-[10pt] text-black mb-[1mm]">
                      {isLegacyEra ? 'KOKURIKULER' : 'II. KOKURIKULER'}
                    </div>
                    <div className="border border-black px-2.5 py-2 text-[8.5pt] leading-[1.35] text-justify">
                      {kokuParts.body}
                      {kokuParts.boldSuffix && <strong className="font-bold">{kokuParts.boldSuffix}</strong>}
                    </div>
                  </div>
                );
              })()}

              {/* Section: EKSTRAKURIKULER */}
              <div className="mb-[2.5mm]">
                <div className="font-bold text-[10pt] text-black mb-[1mm]">
                  {isLegacyEra ? 'EKSTRA KURIKULER' : `${showKokurikuler ? 'III' : 'II'}. EKSTRA KURIKULER`}
                </div>
                <table className="w-full table-fixed border-collapse border border-black text-[8.5pt] leading-[1.25] text-black">
                  <colgroup>
                    <col className="w-[12mm]" />
                    <col className="w-[55mm]" />
                    <col className="w-[113mm]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#cdcdcd] border-b border-black font-bold">
                      <th className="py-[1.2mm] text-center border-r border-black font-bold text-black">No</th>
                      <th className="py-[1.2mm] px-[2.5mm] text-center border-r border-black font-bold text-black">Ekstrakurikuler</th>
                      <th className="py-[1.2mm] px-[2.5mm] text-center font-bold text-black">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ekskulList.length > 0 ? (
                      ekskulList?.map((e: any, idx: number) => {
                        const ekParts = formatEkskulKeterangan(e);
                        return (
                          <tr key={`ekskul-${idx}`} className="border-b border-black">
                            <td className="py-[1.2mm] text-center border-r border-black">{idx + 1}</td>
                            <td className="py-[1.2mm] px-[2.5mm] text-left border-r border-black font-medium">{e.nama_ekskul || e.nama || '-'}</td>
                            <td className="py-[1.2mm] px-[2.5mm] text-left">
                              {ekParts.body}
                              {ekParts.boldSuffix && <strong className="font-bold">{ekParts.boldSuffix}</strong>}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr className="border-b border-black">
                        <td className="py-[1.2mm] text-center border-r border-black">1</td>
                        <td className="py-[1.2mm] px-[2.5mm] text-left border-r border-black">-</td>
                        <td className="py-[1.2mm] px-[2.5mm] text-left">-</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Section: KETIDAKHADIRAN & CATATAN WALI KELAS */}
              {isLegacyEra ? (
                <>
                  {/* Preset 2 Kelompok (2024/2025 ke belakang): Ketidakhadiran & Catatan Wali Kelas terpisah */}
                  <div className="mb-[4mm]">
                    <table className="w-[98mm] table-fixed border-collapse border border-black text-[8.5pt] leading-[1.35] text-black">
                      <colgroup>
                        <col className="w-[46mm]" />
                        <col className="w-[6mm]" />
                        <col className="w-[18mm]" />
                        <col className="w-[28mm]" />
                      </colgroup>
                      <tbody>
                        <tr className="border-b border-black">
                          <td className="py-[1.6mm] px-[2.5mm] text-center">Sakit</td>
                          <td className="py-[1.6mm] text-center">:</td>
                          <td className="py-[1.6mm] text-center font-bold">{(absensi.sakit ?? 0) > 0 ? absensi.sakit : '-'}</td>
                          <td className="py-[1.6mm] px-[2mm] text-center">{(absensi.sakit ?? 0) > 0 ? 'hari' : ''}</td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="py-[1.6mm] px-[2.5mm] text-center">Izin</td>
                          <td className="py-[1.6mm] text-center">:</td>
                          <td className="py-[1.6mm] text-center font-bold">{(absensi.izin ?? 0) > 0 ? absensi.izin : '-'}</td>
                          <td className="py-[1.6mm] px-[2mm] text-center">{(absensi.izin ?? 0) > 0 ? 'hari' : ''}</td>
                        </tr>
                        <tr>
                          <td className="py-[1.6mm] px-[2.5mm] text-center">Tanpa Keterangan</td>
                          <td className="py-[1.6mm] text-center">:</td>
                          <td className="py-[1.6mm] text-center font-bold">{(absensi.alpa ?? 0) > 0 ? absensi.alpa : '-'}</td>
                          <td className="py-[1.6mm] px-[2mm] text-center">{(absensi.alpa ?? 0) > 0 ? 'hari' : ''}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="mb-[4mm]">
                    <div className="font-bold text-[9.5pt] text-black mb-[1.5mm] uppercase">
                      CATATAN WALI KELAS
                    </div>
                    <div className="border border-black px-[3mm] py-[2.5mm] min-h-[18mm] flex items-center text-[8.5pt] leading-relaxed text-black text-justify">
                      {catatanWali}
                    </div>
                  </div>
                </>
              ) : (
                <div className="mb-[2.5mm]">
                  <div className="font-bold text-[10pt] text-black mb-[1mm]">
                    {showKokurikuler ? 'IV' : 'III'}. KETIDAKHADIRAN
                  </div>
                  <table className="w-full table-fixed border-collapse border border-black text-[8.5pt] leading-[1.25] text-black">
                    <colgroup>
                      <col className="w-[38mm]" />
                      <col className="w-[25mm]" />
                      <col className="w-[117mm]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-[#cdcdcd] border-b border-black font-bold">
                        <th colSpan={2} className="py-[1.2mm] text-center border-r border-black font-bold text-black">Ketidakhadiran</th>
                        <th className="py-[1.2mm] text-center font-bold text-black">Catatan Wali Kelas</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-black">
                        <td className="py-[1.2mm] px-[2.5mm] text-left border-r border-black">Sakit</td>
                        <td className="py-[1.2mm] text-center border-r border-black font-bold">{(absensi.sakit ?? 0) > 0 ? `${absensi.sakit} Hari` : '-'}</td>
                        <td rowSpan={3} className="py-[1.5mm] px-[3mm] text-left align-middle text-justify leading-snug">
                          {catatanWali}
                        </td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className="py-[1.2mm] px-[2.5mm] text-left border-r border-black">Izin</td>
                        <td className="py-[1.2mm] text-center border-r border-black font-bold">{(absensi.izin ?? 0) > 0 ? `${absensi.izin} Hari` : '-'}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className="py-[1.2mm] px-[2.5mm] text-left border-r border-black">Tanpa Keterangan</td>
                        <td className="py-[1.2mm] text-center border-r border-black font-bold">{(absensi.alpa ?? 0) > 0 ? `${absensi.alpa} Hari` : '-'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Section: KENAIKAN KELAS (Khusus Semester Genap) */}
              {isGenap && (
                <div className="mb-[5mm] text-[8.5pt] text-black">
                  <div className="font-bold text-[10pt] mb-[1.5mm]">
                    {isLegacyEra ? 'KENAIKAN KELAS' : `${showKokurikuler ? 'V' : 'IV'}. KENAIKAN KELAS`}
                  </div>
                  <div className="font-bold mb-[1mm]">Keputusan :</div>
                  <div className="mb-[1.5mm]">
                    Berdasarkan hasil yang dicapai pada semester 1 dan 2, peserta didik ditetapkan
                  </div>
                  <div className="space-y-1">
                    <div className={isMenetap ? 'line-through text-slate-500' : 'font-bold'}>
                      {textNaik}
                    </div>
                    <div className={!isMenetap ? 'line-through text-slate-500' : 'font-bold'}>
                      {textTinggal}  *)
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Blok Tanda Tangan 3 Pihak Menggunakan Universal Signature Engine */}
            <div className={`${isLegacyEra ? 'mt-[10mm]' : 'mt-[4mm] pb-[3mm]'} pt-[2mm] w-full`}>
              <UniversalDocumentSignatures
                layout="triangle_rapor"
                skipFetch={hasExternalData}
                tahunPelajaranId={activeTpId}
                semesterId={activeSemId}
                kelasId={(siswa as any)?.kelas_id}
                titimangsaCity={kota}
                titimangsaDate={dateStr}
                overrideSignerRight={{
                  personName: waliKelasNama,
                  nip: waliKelasNip,
                }}
                overrideSignerCenter={{
                  personName: kepalaSekolahNama,
                  nip: kepalaSekolahNip,
                }}
                fontFamilyClass="font-cambria"
                spacingHeightMm={22}
              />
            </div>
            </Ck1AutoFit>
          </div>
        </PrintDocumentSheet>
      </div>
    </UniversalDocumentModal>
  );
});

RaporSemesterPrintModal.displayName = 'RaporSemesterPrintModal';
