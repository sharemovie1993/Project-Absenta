import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  UniversalDocumentSignatures,
  usePrintHeaderData,
  UniversalStudentIdentity,
  normalizeStudentIdentity,
} from '@/components/ui/PrintHeader';
import { siswaApi, tahunPelajaranApi } from '@/api/academic.api';
import { getKelasAwalCandidates, bulkUpdateKelasAwal } from '@/api/academic/siswa.api';
import { raporApi } from '@/api/rapor.api';
import { useJenjang } from '@/hooks/useJenjang';
import { generateBiodataSiswaPdf, generateBiodataKelasBatchPdf } from '@/utils/print/rapor/renderBiodata';
import {
  resolveBiodataEntryTahunPelajaran,
  type EntryTpCandidate,
} from '@/utils/print/rapor/biodataEntryTpResolver';
import { printPdfBlobUrl, downloadPdfBlobUrl } from '@/utils/print/printPdfBlob';
import {
  resolveJenjangLines,
  formatAlamatDuaBaris,
  formatAnakKe,
  formatIndoDate,
} from '@/utils/print/rapor/raporShared';
import { Loader2, GraduationCap, Check, Users } from 'lucide-react';
import type { LegerStudent } from '../../../types/cetakRapor.types';

export interface BiodataPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedStudent: LegerStudent | null;
  students?: LegerStudent[];
  onSelectStudent?: (student: LegerStudent) => void;
  tahunPelajaranId?: string;
  semesterId?: string;
  tahunPelajaranNama?: string;
  semesterNama?: string;
}

export const BiodataPrintModal: React.FC<BiodataPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  selectedStudent,
  students = [],
  onSelectStudent,
  tahunPelajaranId,
  semesterId,
}) => {
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrintingPdf, setIsPrintingPdf] = useState(false);
  const [isBatchExporting, setIsBatchExporting] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState('');
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);

  // Ambil data kop resmi sekolah & tenant
  const {
    tenantInfo,
    logoDaerahBase64,
    logoSekolahBase64,
    rawSekolah,
  } = usePrintHeaderData();

  const queryClient = useQueryClient();
  const { jenjang, config: jenjangConfig, isJenjangSmk } = useJenjang();
  const [selectedKelasAwalId, setSelectedKelasAwalId] = useState<string>('');
  const [savingKelasAwal, setSavingKelasAwal] = useState(false);
  const [manualSettingsTpId, setManualSettingsTpId] = useState<string>('');
  const [includeStudentPhoto, setIncludeStudentPhoto] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('absenta_biodata_include_photo') !== 'false';
  });

  const handleToggleIncludePhoto = useCallback((checked: boolean) => {
    setIncludeStudentPhoto(checked);
    try {
      window.localStorage.setItem('absenta_biodata_include_photo', String(checked));
    } catch {}
  }, []);

  // Query detail siswa (17 butir lengkap)
  const siswaId = selectedStudent?.id;
  const { data: siswaDetailRes, isLoading: isLoadingDetail } = useQuery({
    queryKey: ['siswa-detail-biodata', siswaId],
    queryFn: () => siswaApi.getById(siswaId!),
    enabled: isOpen && Boolean(siswaId),
    staleTime: 60 * 1000,
  });

  const currentKelasIdForLookup =
    (siswaDetailRes?.data as any)?.kelas_id ||
    (siswaDetailRes?.data as any)?.Kelas?.id ||
    (selectedStudent as any)?.kelas_id ||
    null;

  // Query kandidat Kelas Awal berbasis graf Jurusan -> ProgramKeahlian & Multi-Jenjang
  const { data: kelasAwalCandidatesRes } = useQuery({
    queryKey: ['siswa-kelas-awal-candidates', currentKelasIdForLookup],
    queryFn: () => getKelasAwalCandidates(currentKelasIdForLookup),
    enabled: isOpen && Boolean(currentKelasIdForLookup),
    staleTime: 5 * 60 * 1000,
  });

  const detailSiswa = siswaDetailRes?.data || null;

  // Gabungkan data ringkas student dengan detail lengkap
  const siswa = useMemo(() => {
    return {
      ...(selectedStudent || {}),
      ...(detailSiswa || {}),
    };
  }, [selectedStudent, detailSiswa]);

  // Query daftar Tahun Pelajaran untuk resolusi otomatis Setting Rapor Angkatan Masuk
  const { data: tpListRes } = useQuery({
    queryKey: ['tahun-pelajaran-list-biodata'],
    queryFn: () => tahunPelajaranApi.getAll({ limit: 100 }),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  const tpList: EntryTpCandidate[] = useMemo(() => {
    const raw = (tpListRes as any)?.data;
    return Array.isArray(raw) ? raw : [];
  }, [tpListRes]);

  useEffect(() => {
    setManualSettingsTpId('');
  }, [siswaId]);

  const resolvedEntryTp = useMemo(() => {
    return resolveBiodataEntryTahunPelajaran({
      siswa,
      tpList,
      fallbackTpId: tahunPelajaranId,
      explicitSettingsTpId: manualSettingsTpId || undefined,
    });
  }, [siswa, tpList, tahunPelajaranId, manualSettingsTpId]);

  const effectiveSettingsTpId = resolvedEntryTp.tpId || tahunPelajaranId;
  const effectiveSettingsSemId =
    effectiveSettingsTpId && effectiveSettingsTpId !== tahunPelajaranId ? undefined : semesterId;

  // Query Pengaturan Titimangsa & Pejabat Rapor Resmi (Sesuai TP Masuk Siswa)
  const { data: raporSettingsRes } = useQuery({
    queryKey: ['rapor-settings-biodata', effectiveSettingsTpId, effectiveSettingsSemId],
    queryFn: () =>
      raporApi.getRaporSettings({
        tahun_pelajaran_id: effectiveSettingsTpId,
        semester_id: effectiveSettingsSemId,
      }),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  const raporSettings = useMemo(() => {
    return (raporSettingsRes as any)?.data || raporSettingsRes || null;
  }, [raporSettingsRes]);

  useEffect(() => {
    setSelectedKelasAwalId(String((siswa as any)?.kelas_awal_id || ''));
  }, [siswaId, (siswa as any)?.kelas_awal_id]);

  const currentTingkatSiswa = Number((siswa as any)?.Kelas?.tingkat ?? (siswa as any)?.tingkat ?? 0);
  const entryRomanLabel =
    jenjangConfig.tingkatMin === 1 ? 'I' : jenjangConfig.tingkatMin === 7 ? 'VII' : 'X';

  const resolvedKelasAwalLabel = useMemo(() => {
    const explicitOrResolved = (siswa as any)?.kelas_awal || (siswa as any)?.KelasAwal?.nama_kelas;
    if (explicitOrResolved) return explicitOrResolved;
    if (currentTingkatSiswa > jenjangConfig.tingkatMin) return entryRomanLabel;
    return (siswa as any)?.Kelas?.nama_kelas || (siswa as any)?.nama_kelas || entryRomanLabel;
  }, [siswa, currentTingkatSiswa, jenjangConfig.tingkatMin, entryRomanLabel]);

  const handleSaveKelasAwal = useCallback(async (mode: 'single' | 'rombel') => {
    if (!selectedKelasAwalId) {
      toast.error('Pilih kelas awal masuk terlebih dahulu.');
      return;
    }
    setSavingKelasAwal(true);
    try {
      const payload =
        mode === 'rombel' && currentKelasIdForLookup
          ? { kelas_id: currentKelasIdForLookup, kelas_awal_id: selectedKelasAwalId, only_empty: false }
          : { siswa_ids: siswaId ? [siswaId] : [], kelas_awal_id: selectedKelasAwalId };
      const res = await bulkUpdateKelasAwal(payload);
      if (res.success) {
        toast.success(res.message || 'Kelas awal masuk berhasil disimpan.');
        await queryClient.invalidateQueries({ queryKey: ['siswa-detail-biodata'], exact: false });
      } else {
        toast.error(res.message || 'Gagal menyimpan kelas awal.');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan kelas awal.');
    } finally {
      setSavingKelasAwal(false);
    }
  }, [selectedKelasAwalId, currentKelasIdForLookup, siswaId, queryClient]);

  // Index siswa untuk navigasi batch di header modal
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

  // Engine Tunggal PDF Resmi (dipakai identik oleh Cetak & Unduh PDF)
  const executeSingleBiodataPdf = useCallback(
    async (mode: 'download' | 'print') => {
      if (!siswaId || isExportingPdf || isPrintingPdf) return;
      if (mode === 'print') setIsPrintingPdf(true);
      else setIsExportingPdf(true);

      try {
        const { blobUrl, filename } = await generateBiodataSiswaPdf({
          siswaId,
          tahunPelajaranId,
          semesterId,
          settingsTahunPelajaranId: effectiveSettingsTpId || undefined,
          includePhoto: includeStudentPhoto,
        });
        if (mode === 'print') {
          printPdfBlobUrl(blobUrl, { fileName: filename });
        } else {
          downloadPdfBlobUrl(blobUrl, filename);
        }
      } catch (err) {
        console.error(`[BiodataPrintModal] Gagal ${mode === 'print' ? 'mencetak' : 'mengunduh'} PDF:`, err);
        toast.error(`Gagal menyiapkan PDF biodata untuk ${mode === 'print' ? 'dicetak' : 'diunduh'}.`);
      } finally {
        if (mode === 'print') setIsPrintingPdf(false);
        else setIsExportingPdf(false);
      }
    },
    [siswaId, tahunPelajaranId, semesterId, effectiveSettingsTpId, isExportingPdf, isPrintingPdf, includeStudentPhoto]
  );

  const handleDownloadPdf = useCallback(() => executeSingleBiodataPdf('download'), [executeSingleBiodataPdf]);
  const handlePrintPdf = useCallback(() => executeSingleBiodataPdf('print'), [executeSingleBiodataPdf]);

  const handleDownloadBatchPdf = useCallback(async () => {
    if (!students.length || isBatchExporting) return;
    setIsBatchExporting(true);
    setBatchProgressText(`Menyusun 0/${students.length}...`);
    try {
      const kelasNama =
        (selectedStudent as any)?.kelas ||
        (selectedStudent as any)?.nama_kelas ||
        (selectedStudent as any)?.kelas_nama ||
        'Sekelas';
      const { blobUrl, filename } = await generateBiodataKelasBatchPdf({
        students,
        tahunPelajaranId,
        semesterId,
        ...(manualSettingsTpId ? { settingsTahunPelajaranId: manualSettingsTpId } : {}),
        kelasNama,
        includePhoto: includeStudentPhoto,
        onProgress: (curr, total) => setBatchProgressText(`Menyusun ${curr}/${total}...`),
      });
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.open(blobUrl, '_blank');
      toast.success(`PDF Biodata Sekelas (${students.length} siswa) siap dicetak!`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyusun PDF Biodata sekelas.');
    } finally {
      setIsBatchExporting(false);
      setBatchProgressText('');
    }
  }, [students, selectedStudent, tahunPelajaranId, semesterId, manualSettingsTpId, includeStudentPhoto, isBatchExporting]);

  // Resolusi Jenjang Judul Sampul (e.g. SEKOLAH MENENGAH KEJURUAN / (SMK))
  const { jenjangLine1, jenjangLine2 } = useMemo(() => {
    return resolveJenjangLines(rawSekolah, tenantInfo, siswa, jenjang);
  }, [rawSekolah, tenantInfo, siswa, jenjang]);

  // SSoT Universal Academic Identity Siswa (Wajib sebelum early return)
  const studentIdentity = useMemo(() => {
    return normalizeStudentIdentity(siswa || {});
  }, [siswa]);

  if (!isOpen || !selectedStudent) return null;

  // Data Pejabat & Titimangsa Sesuai Pengaturan Rapor Resmi
  const kota =
    raporSettings?.tempat_terbit ||
    (rawSekolah as any)?.kota ||
    tenantInfo.city ||
    'Purwakarta';

  const rawTanggalRapor =
    raporSettings?.tanggal_rapor_ganjil ||
    raporSettings?.tanggal_rapor ||
    raporSettings?.tanggal_rapor_genap;

  const titimangsaDate = rawTanggalRapor
    ? formatIndoDate(rawTanggalRapor)
    : formatIndoDate(new Date());

  const titimangsa = `${kota}, ${titimangsaDate}`;

  const profilSekolahItems: Array<[string, string]> = [
    ['Nama Sekolah', rawSekolah?.nama || tenantInfo.name || '-'],
    ['NPSN', rawSekolah?.npsn || '-'],
    ['NIS/NSS/NDS', rawSekolah?.nss || rawSekolah?.kode_sekolah || '-'],
    ['Alamat Sekolah', rawSekolah?.alamat || tenantInfo.address || '-'],
    ['Desa', rawSekolah?.kelurahan || '-'],
    ['Kecamatan', rawSekolah?.kecamatan || '-'],
    ['Kabupaten', rawSekolah?.kota || '-'],
    ['Provinsi', rawSekolah?.provinsi || '-'],
    ['Website', rawSekolah?.website || tenantInfo.website || '-'],
    ['Email', rawSekolah?.email || tenantInfo.email || '-'],
  ];
  const alamatKontakSekolah = [
    rawSekolah?.kode_pos ? `Kode Pos ${rawSekolah.kode_pos}` : '',
    rawSekolah?.telepon || tenantInfo.phone
      ? `Telp. ${rawSekolah?.telepon || tenantInfo.phone}`
      : '',
  ]
    .filter(Boolean)
    .join(', ');

  const kepalaSekolahNama =
    raporSettings?.kepsek_nama ||
    (rawSekolah as any)?.kepala_sekolah ||
    tenantInfo.kepala_sekolah ||
    'Kepala Sekolah';

  const rawKepsekNip =
    raporSettings?.kepsek_nip ||
    (rawSekolah as any)?.nip_kepala_sekolah ||
    tenantInfo.nip_kepala_sekolah ||
    '-';
  const cleanKepsekNip = rawKepsekNip ? String(rawKepsekNip).replace(/^NIP\.?\s*/i, '').trim() : '-';
  const kepalaSekolahNip = cleanKepsekNip || '-';

  // Formulasi data 17 Butir Resmi
  const tglMasuk = studentIdentity.tanggalMasuk || formatIndoDate((siswa as any).tanggal_masuk);

  const alamatSiswaDuaBaris = formatAlamatDuaBaris(
    siswa.alamat,
    siswa.dusun,
    siswa.rt,
    siswa.rw,
    siswa.kelurahan,
    siswa.kecamatan,
    siswa.kabupaten,
    siswa.provinsi
  );

  const rawAlamatSiswa = String(siswa.alamat || '').trim().toLowerCase();
  const rawAlamatOrtu = String(siswa.alamat_ortu || '').trim();
  const hasOwnAlamatOrtu = Boolean(rawAlamatOrtu && rawAlamatOrtu.toLowerCase() !== rawAlamatSiswa);
  const alamatOrtuDuaBaris = hasOwnAlamatOrtu
    ? formatAlamatDuaBaris(
        rawAlamatOrtu,
        siswa.dusun_ortu,
        siswa.rt_ortu,
        siswa.rw_ortu,
        siswa.kelurahan_ortu,
        siswa.kecamatan_ortu,
        siswa.kabupaten_ortu
      )
    : alamatSiswaDuaBaris;

  const hasWali = studentIdentity.namaWali !== '-';

  const rawAlamatWali = String(siswa.alamat_wali || '').trim();
  const alamatWaliDuaBaris = hasWali
    ? rawAlamatWali
      ? formatAlamatDuaBaris(
          rawAlamatWali,
          siswa.dusun_wali,
          siswa.rt_wali,
          siswa.rw_wali,
          siswa.kelurahan_wali,
          siswa.kecamatan_wali,
          siswa.kabupaten_wali
        )
      : alamatOrtuDuaBaris
    : '-';

  // Tabel 17 Butir (Identik dengan renderBiodata.ts)
  const butirItems: Array<{ no: string; label: string; titik: string; val: string; isIndent?: boolean; isHeader?: boolean; isBold?: boolean }> = [
    { no: '1.', label: 'Nama Peserta Didik Lengkap', titik: ':', val: studentIdentity.nama.toUpperCase(), isBold: true },
    { no: '2.', label: 'Nomor Induk Siswa / NISN', titik: ':', val: `${studentIdentity.nis} / ${studentIdentity.nisn}` },
    { no: '3.', label: 'Tempat Tanggal Lahir', titik: ':', val: studentIdentity.ttlFormatted },
    { no: '4.', label: 'Jenis Kelamin', titik: ':', val: studentIdentity.jenisKelaminLabel },
    { no: '5.', label: 'Agama / Kepercayaan', titik: ':', val: studentIdentity.agama },
    { no: '6.', label: 'Status dalam Keluarga', titik: ':', val: (siswa as any).status_dalam_keluarga || 'Anak Kandung' },
    { no: '7.', label: 'Anak ke', titik: ':', val: formatAnakKe((siswa as any).anak_ke) },
    { no: '8.', label: 'Alamat Peserta Didik', titik: ':', val: alamatSiswaDuaBaris },
    { no: '9.', label: 'Nomor Telepon Rumah', titik: ':', val: (siswa as any).no_telepon || (siswa as any).no_hp || studentIdentity.kontakOrtu },
    { no: '10.', label: 'Sekolah Asal', titik: ':', val: studentIdentity.sekolahAsal },
    { no: '11.', label: 'Diterima di sekolah ini', titik: '', val: '', isHeader: true },
    { no: '', label: 'Di kelas', titik: ':', val: resolvedKelasAwalLabel, isIndent: true },
    { no: '', label: 'Pada tanggal', titik: ':', val: tglMasuk, isIndent: true },
    { no: '12.', label: 'Nama Orang Tua', titik: '', val: '', isHeader: true },
    { no: '', label: 'a. Ayah', titik: ':', val: studentIdentity.namaAyah, isIndent: true },
    { no: '', label: 'b. Ibu', titik: ':', val: studentIdentity.namaIbu, isIndent: true },
    { no: '13.', label: 'Alamat Orang Tua', titik: ':', val: alamatOrtuDuaBaris },
    { no: '', label: 'Nomor Telepon Rumah', titik: ':', val: (siswa as any).no_telepon_ortu || studentIdentity.kontakOrtu, isIndent: true },
    { no: '14.', label: 'Pekerjaan Orang Tua', titik: '', val: '', isHeader: true },
    { no: '', label: 'a. Ayah', titik: ':', val: studentIdentity.pekerjaanAyah, isIndent: true },
    { no: '', label: 'b. Ibu', titik: ':', val: studentIdentity.pekerjaanIbu, isIndent: true },
    { no: '15.', label: 'Nama Wali Peserta Didik', titik: ':', val: studentIdentity.namaWali },
    { no: '16.', label: 'Alamat Wali Peserta Didik', titik: ':', val: alamatWaliDuaBaris },
    { no: '', label: 'Nomor Telepon Rumah', titik: ':', val: hasWali ? ((siswa as any).no_telepon_wali || studentIdentity.noHpWali || '-') : '-', isIndent: true },
    { no: '17.', label: 'Pekerjaan Wali Peserta Didik', titik: ':', val: hasWali ? studentIdentity.pekerjaanWali : '-' },
  ];

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pratinjau Sampul, Profil Sekolah & Biodata Siswa"
      subtitle={`${siswa.nama_siswa || 'Siswa'} (NIS: ${siswa.nis || '-'}) • ${siswa.nama_kelas || 'Kelas'}`}
      orientation="portrait"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      batchTotal={students.length}
      batchCurrentIndex={currentIndex}
      onPrevBatch={currentIndex > 0 ? handlePrevBatch : undefined}
      onNextBatch={currentIndex < students.length - 1 ? handleNextBatch : undefined}
      onPrint={handlePrintPdf}
      printButtonText={isPrintingPdf ? 'Menyiapkan...' : 'Cetak'}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExportingPdf ? 'Menyusun PDF...' : 'Unduh PDF'}
      onDownloadBatchPdf={students.length > 1 ? handleDownloadBatchPdf : undefined}
      isBatchDownloading={isBatchExporting}
      batchDownloadButtonText={batchProgressText || `Cetak Sekaligus (${students.length})`}
      size="5xl"
    >
      <div className="flex flex-col gap-10 items-center w-full py-4 print:py-0 print:gap-0">
        {isLoadingDetail && (
          <div className="flex items-center gap-2 p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-medium text-indigo-700 dark:text-indigo-300 w-full max-w-[210mm]">
            <Loader2 size={16} className="animate-spin shrink-0" />
            <span>Memuat rincian data diri dan keluarga dari database...</span>
          </div>
        )}

        {/* Bar Penetapan Kelas Awal Masuk (Multi-Jenjang & Relasional Program Keahlian — print:hidden) */}
        {(currentTingkatSiswa > jenjangConfig.tingkatMin || (siswa as any)?.kelas_awal_needs_selection) && kelasAwalCandidatesRes && (
          <div className="print:hidden w-full max-w-[210mm] p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
                <GraduationCap size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    Diterima di Kelas (Butir 11)
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50">
                    {resolvedKelasAwalLabel}
                  </span>
                  {(siswa as any)?.kelas_awal_needs_selection && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
                      Pilih Rombel Spesifik
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {isJenjangSmk && kelasAwalCandidatesRes.program_keahlian_nama
                    ? `Kandidat kelas tingkat ${jenjangConfig.tingkatMin} (${entryRomanLabel}) untuk Program Keahlian ${kelasAwalCandidatesRes.program_keahlian_nama}.`
                    : `Kandidat kelas tingkat awal (${entryRomanLabel}) untuk jenjang ${jenjang}.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              <select
                value={selectedKelasAwalId}
                onChange={(e) => setSelectedKelasAwalId(e.target.value)}
                disabled={savingKelasAwal}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Pilih Kelas Awal ({entryRomanLabel}) --</option>
                {kelasAwalCandidatesRes.candidates.length > 0 && (
                  <optgroup
                    label={
                      isJenjangSmk && kelasAwalCandidatesRes.program_keahlian_nama
                        ? `Kelas ${entryRomanLabel} — ${kelasAwalCandidatesRes.program_keahlian_nama}`
                        : `Kelas Tingkat Awal (${entryRomanLabel} — ${jenjang})`
                    }
                  >
                    {kelasAwalCandidatesRes.candidates.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama_kelas}
                      </option>
                    ))}
                  </optgroup>
                )}
                {kelasAwalCandidatesRes.other_classes.length > 0 && (
                  <optgroup label="Kelas Lain (Khusus Siswa Pindahan / Mutasi)">
                    {kelasAwalCandidatesRes.other_classes.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama_kelas}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <button
                type="button"
                onClick={() => handleSaveKelasAwal('single')}
                disabled={savingKelasAwal || !selectedKelasAwalId}
                className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                title="Simpan kelas awal khusus untuk siswa ini"
              >
                <Check size={12} />
                <span>Siswa Ini</span>
              </button>

              {currentKelasIdForLookup && (
                <button
                  type="button"
                  onClick={() => handleSaveKelasAwal('rombel')}
                  disabled={savingKelasAwal || !selectedKelasAwalId}
                  className="h-8 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  title="Terapkan kelas awal yang dipilih ke seluruh siswa di rombel ini"
                >
                  <Users size={12} />
                  <span>1 Rombel</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Opsi Penyertaan Foto Siswa pada Kotak Pas Foto 3x4 (print:hidden) */}
        <div className="print:hidden w-full max-w-[210mm] px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
              Penyertaan Foto Siswa (Kotak Pas Foto 3×4)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {includeStudentPhoto
                ? 'Foto profil siswa otomatis dicetak ke dalam kotak pas foto 3×4 (berlaku untuk Cetak & Unduh PDF).'
                : 'Dinonaktifkan — kotak pas foto 3×4 dicetak kosong agar bisa ditempel pas foto fisik secara manual.'}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={includeStudentPhoto}
              onChange={(e) => handleToggleIncludePhoto(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {includeStudentPhoto ? 'Sertakan Foto' : 'Kosongkan Kotak Foto'}
            </span>
          </label>
        </div>

        {/* Pilihan Periode Setting Rapor (Kepala Sekolah & Titimangsa Angkatan Masuk) */}
        {tpList.length > 0 && (
          <div className="print:hidden w-full max-w-[210mm] px-3.5 py-2.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  Pejabat Kepala Sekolah &amp; Titimangsa (Setting Rapor)
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                  {manualSettingsTpId
                    ? 'Dipilih Manual'
                    : resolvedEntryTp.source === 'tanggal_masuk'
                    ? 'Otomatis Tanggal Masuk'
                    : resolvedEntryTp.source === 'tingkat'
                    ? 'Otomatis Angkatan Kelas'
                    : 'Periode Aktif'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Kepala Sekolah tampil: <span className="font-bold text-slate-800 dark:text-slate-200">{kepalaSekolahNama}</span>
              </p>
            </div>
            <select
              aria-label="Pilih Tahun Pelajaran Setting Rapor Biodata"
              value={manualSettingsTpId}
              onChange={(e) => setManualSettingsTpId(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="">
                Otomatis ({resolvedEntryTp.matchedTp?.tahun ? `TP ${resolvedEntryTp.matchedTp.tahun}` : 'Angkatan Masuk'})
              </option>
              {tpList.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  TP {tp.tahun} {tp.is_active ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════ */}
        {/* LEMBAR 1: COVER / SAMPUL LUAR RAPOR RESMI                     */}
        {/* Desain & Font Ukuran Sesuai dengan renderOfficialCoverRaporPage*/}
        {/* ═════════════════════════════════════════════════════════════ */}
        <PrintDocumentSheet
          orientation="portrait"
          style={{ padding: '24mm 20mm 20mm 20mm' }}
          className="bg-white text-black font-cambria select-none border-none shadow-2xl print:shadow-none print:m-0"
        >
          <div className="w-full h-full flex flex-col justify-between items-center text-center">
            {/* Bagian Atas: Logo Daerah & Jenjang Title */}
            <div className="w-full flex flex-col items-center">
              {/* 1. Top Logo (Logo Daerah Kop Surat) */}
              <div className="w-[32mm] h-[38mm] flex items-center justify-center">
                {showLogoDaerah && logoDaerahBase64 ? (
                  <img
                    src={logoDaerahBase64}
                    alt="Logo Daerah"
                    className="max-h-[38mm] max-w-[32mm] w-auto h-auto object-contain"
                  />
                ) : (
                  <div className="w-full h-full border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                    Logo Daerah
                  </div>
                )}
              </div>

              {/* 2. Jenjang Title (Cambria 16pt Bold) */}
              <div className="mt-[12mm] text-black font-bold text-[16pt] leading-[1.3] uppercase tracking-[0.5px]">
                <div>{jenjangLine1}</div>
                <div>{jenjangLine2}</div>
              </div>
            </div>

            {/* Bagian Tengah: Logo Sekolah (46mm x 46mm) */}
            <div className="my-[12mm] flex flex-col items-center justify-center">
              <div className="w-[46mm] h-[46mm] flex items-center justify-center">
                {showLogoSekolah && logoSekolahBase64 ? (
                  <img
                    src={logoSekolahBase64}
                    alt="Logo Sekolah"
                    className="max-h-[46mm] max-w-[46mm] w-auto h-auto object-contain"
                  />
                ) : (
                  <div className="w-[44mm] h-[44mm] rounded-full border-[1.5px] border-slate-500 flex flex-col items-center justify-center text-[9pt] text-slate-600 font-normal leading-tight">
                    <span>LOGO</span>
                    <span>SEKOLAH</span>
                  </div>
                )}
              </div>
            </div>

            {/* Bagian Bawah: Kotak Identitas Siswa (Lebar 145mm) */}
            <div className="w-[145mm] mx-auto flex flex-col items-center">
              {/* Nama Peserta Didik */}
              <div className="w-full">
                <div className="font-bold text-[14pt] text-black text-center mb-[2.5mm]">
                  Nama Peserta Didik :
                </div>
                <div className="w-full h-[14mm] border-[2px] border-black bg-white flex items-center justify-center px-4">
                  <span className="font-bold text-[16pt] text-black uppercase tracking-[0.5px] text-center truncate">
                    {siswa.nama_siswa || siswa.nama || '-'}
                  </span>
                </div>
              </div>

              {/* Jarak ke NIS */}
              <div className="w-full mt-[5.5mm]">
                <div className="font-bold text-[14pt] text-black text-center mb-[2.5mm]">
                  NIS / NISN :
                </div>
                <div className="w-full h-[14mm] border-[2px] border-black bg-white flex items-center justify-center px-4">
                  <span className="font-bold text-[16pt] text-black tracking-[1px] text-center">
                    {siswa.nis || '-'} / {siswa.nisn || '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* Bagian Paling Bawah: Footer Kementerian (1 Baris Utuh + REPUBLIK INDONESIA) */}
            <div className="mt-auto pt-[14mm] w-full text-center font-bold text-[13.5pt] leading-[1.45] text-black uppercase tracking-[0.2px]">
              <div className="whitespace-nowrap">KEMENTERIAN PENDIDIKAN, KEBUDAYAAN, RISET, DAN TEKNOLOGI</div>
              <div>REPUBLIK INDONESIA</div>
            </div>
          </div>
        </PrintDocumentSheet>

        {/* LEMBAR 2: PROFIL SEKOLAH */}
        <PrintDocumentSheet
          orientation="portrait"
          style={{ padding: '24mm 20mm 20mm 20mm', letterSpacing: 'normal' }}
          className="bg-white text-black font-cambria select-none border-none shadow-2xl print:shadow-none print:m-0"
        >
          <div className="w-full h-full text-black">
            <div className="text-center font-bold text-[13pt] leading-[1.7]">
              <div>{jenjangLine1}</div>
              <div>{jenjangLine2}</div>
            </div>

            <div className="ml-[30mm] mt-[16mm] grid grid-cols-[48mm_4mm_minmax(0,1fr)] gap-y-[7mm] text-[10pt] leading-[1.5]">
              {profilSekolahItems?.map(([label, value]) => {
                const isWebsite = label === 'Website' && value !== '-';
                return (
                  <React.Fragment key={label}>
                    <div>{label}</div>
                    <div>:</div>
                    <div className="min-w-0 whitespace-pre-wrap break-words">
                      {isWebsite ? (
                        <a
                          href={value.startsWith('http') ? value : `https://${value}`}
                          className="text-blue-700 underline"
                        >
                          {value}
                        </a>
                      ) : (
                        value
                      )}
                    </div>
                    {label === 'Alamat Sekolah' && alamatKontakSekolah && (
                      <>
                        <div />
                        <div />
                        <div className="min-w-0 whitespace-pre-wrap break-words">
                          {alamatKontakSekolah}
                        </div>
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </PrintDocumentSheet>

        {/* ═════════════════════════════════════════════════════════════ */}
        {/* LEMBAR 3: KETERANGAN TENTANG DIRI PESERTA DIDIK (17 BUTIR)   */}
        {/* Desain, Kolom & Ukuran Sesuai renderOfficialBiodataPage       */}
        {/* ═════════════════════════════════════════════════════════════ */}
        <PrintDocumentSheet
          orientation="portrait"
          style={{ padding: '15mm 16mm 12mm 16mm' }}
          className="bg-white text-black font-cambria select-none border-none shadow-2xl print:shadow-none print:m-0"
        >
          <div className="w-full h-full flex flex-col justify-between text-black">
            {/* Header Title (Cambria 16pt Bold) */}
            <div className="text-center mb-[4mm]">
              <h1 className="font-bold text-[16pt] text-black uppercase tracking-[0.5px]">
                KETERANGAN TENTANG DIRI PESERTA DIDIK
              </h1>
            </div>

            {/* Tabel 17 Butir Resmi (Cambria 12pt) */}
            <div className="flex-1 w-full">
              <table className="w-full table-fixed border-collapse text-[12pt] leading-[1.4] text-black">
                <colgroup>
                  <col className="w-[8mm]" />
                  <col className="w-[69mm]" />
                  <col className="w-[4mm]" />
                  <col className="w-[97mm]" />
                </colgroup>
                <tbody>
                  {butirItems.map((item, idx) => (
                    <tr key={`biodata-row-${idx}`} className="align-top">
                      {/* Kolom 1: No */}
                      <td className="py-[1.2mm] text-left font-normal">
                        {item.no}
                      </td>

                      {/* Kolom 2: Label */}
                      <td className={`py-[1.2mm] text-left font-normal pr-1 ${item.isIndent ? 'pl-[5mm]' : ''}`}>
                        {item.label}
                      </td>

                      {/* Kolom 3: Titik Dua */}
                      <td className="py-[1.2mm] text-center font-normal">
                        {item.titik}
                      </td>

                      {/* Kolom 4: Nilai / Isian */}
                      <td
                        className={`py-[1.2mm] text-left pl-[2mm] whitespace-pre-line ${
                          item.isBold ? 'font-bold' : 'font-normal'
                        }`}
                      >
                        {item.isHeader ? '' : item.val}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Blok Bawah: Pas Foto 3x4 & Tanda Tangan Kepala Sekolah */}
            <div className="mt-[5mm] flex items-end justify-between w-full">
              {/* Kotak Pas Foto 3x4 Menggunakan Universal Photo Subsystem */}
              <div className="ml-[46mm] shrink-0">
                {includeStudentPhoto ? (
                  <UniversalStudentIdentity
                    identityOverride={studentIdentity}
                    mode="print"
                    showPhoto={true}
                    photoSizeMm={{ width: 28, height: 36 }}
                    variant="photo_only"
                    fields={[]}
                  />
                ) : (
                  <div
                    className="border border-black flex flex-col items-center justify-center text-center text-[10pt] leading-tight text-black bg-white"
                    style={{ width: '28mm', height: '36mm' }}
                  >
                    <span>Pas Foto</span>
                    <span>3x4</span>
                  </div>
                )}
              </div>

              {/* Blok Tanda Tangan Kepala Sekolah (Sisi Kanan) Menggunakan Universal Engine */}
              <div className="w-[75mm] shrink-0 text-left">
                <UniversalDocumentSignatures
                  layout="single_kepsek"
                  tahunPelajaranId={tahunPelajaranId}
                  semesterId={semesterId}
                  titimangsaCity={kota}
                  titimangsaDate={titimangsaDate}
                  overrideSignerRight={{
                    personName: kepalaSekolahNama,
                    nip: kepalaSekolahNip,
                  }}
                  fontFamilyClass="font-cambria"
                  spacingHeightMm={20}
                />
              </div>
            </div>
          </div>
        </PrintDocumentSheet>
      </div>
    </UniversalDocumentModal>
  );
});

BiodataPrintModal.displayName = 'BiodataPrintModal';
