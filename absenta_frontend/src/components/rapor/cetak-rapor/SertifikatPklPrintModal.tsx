import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  UniversalDocumentSignatures,
  PrintHeader,
  usePrintHeaderData,
  UniversalStudentIdentity,
  normalizeStudentIdentity,
} from '@/components/ui/PrintHeader';
import { Button } from '@/components/ui/Button';
import { hubinApi } from '@/api/hubin.api';
import { siswaApi } from '@/api/academic.api';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import { generateSertifikatSinglePdf, generateSertifikatBatchPdf, type SertifikatPklPrintData, formatTanggalIndonesia, getPredikatLabel, getPredikatHuruf } from '@/utils/print/modules/pdfSertifikatPkl';
import { printPdfBlobUrl, downloadPdfBlobUrl } from '@/utils/print/printPdfBlob';
import { toast } from 'react-hot-toast';
import {
  PengaturanCetakSertifikatModal,
  getStoredSertifikatSettings,
  saveStoredSertifikatSettings,
  mergeSertifikatSettings,
  type SertifikatTemplateVariant,
} from '@/components/hubin/PengaturanCetakSertifikatModal';
import {
  SertifikatPklModernFrontSheet,
  SertifikatPklModernBackSheet,
  exportSertifikatDomToPdf,
} from '@/components/hubin/SertifikatPklModernSheets';
import {
  SertifikatPklClassicExtendedFrontSheet,
  SertifikatPklClassicExtendedBackSheet,
} from '@/components/hubin/SertifikatPklClassicExtendedSheets';
import {
  PklSignaturesBlock,
  resolveActivePklSigners,
  resolveActiveBackPklSigners,
} from '@/components/hubin/PklSignaturesBlock';
import { SertifikatCustomSheet } from '@/components/hubin/sertifikat-editor/SertifikatCustomSheet';
import { SertifikatTemplateEditorModal } from '@/components/hubin/sertifikat-editor/SertifikatTemplateEditorModal';
import { createDefaultCustomLayout } from '@/components/hubin/sertifikat-editor/sertifikatLayoutSchema';
import { Loader2, AlertCircle, SlidersHorizontal, LayoutTemplate } from 'lucide-react';
import type { LegerStudent } from '../../../types/cetakRapor.types';

export interface SertifikatPklPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedStudent: LegerStudent | null;
  students?: LegerStudent[];
  onSelectStudent?: (student: LegerStudent) => void;
  selectedKelas?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  tahunPelajaranNama?: string;
  semesterNama?: string;
  showLogoKananInitial?: boolean;
}

export const SertifikatPklPrintModal: React.FC<SertifikatPklPrintModalProps> = React.memo(({
  isOpen,
  onClose,
  selectedStudent,
  students = [],
  onSelectStudent,
  selectedKelas = '',
  tahunPelajaranId = '',
  showLogoKananInitial = true,
}) => {
  const queryClient = useQueryClient();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrintingPdf, setIsPrintingPdf] = useState(false);
  const [isBatchExporting, setIsBatchExporting] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState('');
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(showLogoKananInitial);
  const [previewTemplateOverride, setPreviewTemplateOverride] = useState<SertifikatTemplateVariant | null>(null);
  const [isTemplateSettingsOpen, setIsTemplateSettingsOpen] = useState(false);
  const [isVisualEditorOpen, setIsVisualEditorOpen] = useState(false);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const modernContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setPreviewTemplateOverride(null);
    }
  }, [isOpen]);

  const { tenantInfo, rawSekolah, logoDaerahBase64, logoSekolahBase64 } = usePrintHeaderData();

  const siswaId = selectedStudent?.id;

  // 1. Fetch Data Penempatan Siswa
  const { data: penempatanRes, isLoading: isLoadingPenempatan } = useQuery({
    queryKey: ['hubin-penempatan-cert-pkl', siswaId, selectedKelas, tahunPelajaranId],
    queryFn: () =>
      hubinApi.getPenempatan({
        search: selectedStudent?.nis || selectedStudent?.nama_siswa,
        kelas_id: selectedKelas,
        tahun_pelajaran_id: tahunPelajaranId,
        limit: 10,
      }),
    enabled: isOpen && Boolean(siswaId),
    staleTime: 60 * 1000,
  });

  // 2. Fetch Detail Siswa (Tempat/Tgl Lahir & Foto)
  const { data: siswaDetailRes } = useQuery({
    queryKey: ['siswa-detail-cert-pkl', siswaId],
    queryFn: () => siswaApi.getById(siswaId!),
    enabled: isOpen && Boolean(siswaId),
    staleTime: 60 * 1000,
  });

  const detailSiswa = siswaDetailRes?.data || null;

  const placement = useMemo(() => {
    const raw = (penempatanRes as any)?.list || (Array.isArray((penempatanRes as any)?.data) ? (penempatanRes as any).data : (penempatanRes as any)?.data?.list) || [];
    const list: any[] = Array.isArray(raw) ? raw : [];
    const matchingPlacements = list.filter(
      (p: any) =>
        p.siswa_id === siswaId ||
        p.Siswa?.id === siswaId ||
        p.Siswa?.nis === selectedStudent?.nis
    );
    if (matchingPlacements.length === 0) return null;

    // Prioritaskan status != 'BATAL', memiliki nilai_akhir_pkl, dan paling mutakhir
    return [...matchingPlacements].sort((a, b) => {
      const aNotBatal = a.status !== 'BATAL' ? 1 : 0;
      const bNotBatal = b.status !== 'BATAL' ? 1 : 0;
      if (bNotBatal !== aNotBatal) return bNotBatal - aNotBatal;

      const aHasScore = a.nilai_akhir_pkl != null ? 1 : 0;
      const bHasScore = b.nilai_akhir_pkl != null ? 1 : 0;
      if (bHasScore !== aHasScore) return bHasScore - aHasScore;

      return new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
    })[0];
  }, [penempatanRes, siswaId, selectedStudent]);

  // Filter siswa layak cetak sertifikat saja agar navigasi Next/Prev & Batch tidak pernah bypass
  const eligibleStudents = useMemo(
    () => students.filter((s) => Boolean(s.dokumen_eligibility?.sertifikat_pkl?.eligible)),
    [students]
  );
  const isCurrentEligible = Boolean(selectedStudent?.dokumen_eligibility?.sertifikat_pkl?.eligible);

  // 3. Fetch Detail Data Sertifikat PKL Resmi (Single Source of Truth dari Pengaturan Hubin & Akademik)
  const placementId = placement?.id;
  const {
    data: certDetailRes,
    isLoading: isLoadingCertDetail,
    isError: isErrorCertDetail,
    error: certDetailError,
  } = useQuery({
    queryKey: ['hubin-sertifikat-data', placementId],
    queryFn: () => hubinApi.getSertifikatPklData(placementId!),
    enabled: isOpen && Boolean(placementId) && isCurrentEligible,
    retry: false,
    staleTime: 60 * 1000,
  });

  const certDetail = certDetailRes?.data || certDetailRes || null;
  const isLockedOrBlocked = !isCurrentEligible || isErrorCertDetail || (!isLoadingPenempatan && !placement);

  // Resolusi Kaprog & Waka Hubin otomatis dari Struktur Organisasi sesuai Jurusan siswa
  const resolvedJurusanId =
    (certDetail as any)?.Siswa?.jurusan_id ||
    (certDetail as any)?.Siswa?.Jurusan?.id ||
    (detailSiswa as any)?.jurusan_id ||
    (detailSiswa as any)?.Jurusan?.id ||
    (placement as any)?.Siswa?.jurusan_id ||
    undefined;

  const docSigners = useDocumentSigners({
    tahunPelajaranId: tahunPelajaranId || undefined,
    jurusanId: resolvedJurusanId,
  });

  const orgSigners = useMemo(
    () => ({
      kaprogName: docSigners.kaprog?.isAssigned ? docSigners.kaprog.personName : undefined,
      kaprogNip: docSigners.kaprog?.isAssigned ? docSigners.kaprog.nip : undefined,
      wakaHubinName: docSigners.wakaHubin?.isAssigned ? docSigners.wakaHubin.personName : undefined,
      wakaHubinNip: docSigners.wakaHubin?.isAssigned ? docSigners.wakaHubin.nip : undefined,
    }),
    [docSigners.kaprog, docSigners.wakaHubin]
  );

  // Index siswa layak untuk navigasi batch (strict: hanya siswa eligible)
  const currentIndex = useMemo(() => {
    if (!selectedStudent || eligibleStudents.length === 0) return 0;
    const idx = eligibleStudents.findIndex((s) => s.id === selectedStudent.id);
    return idx >= 0 ? idx : 0;
  }, [eligibleStudents, selectedStudent]);

  const handlePrevBatch = useCallback(() => {
    if (currentIndex > 0 && onSelectStudent && eligibleStudents[currentIndex - 1]) {
      onSelectStudent(eligibleStudents[currentIndex - 1]);
    }
  }, [currentIndex, eligibleStudents, onSelectStudent]);

  const handleNextBatch = useCallback(() => {
    if (currentIndex < eligibleStudents.length - 1 && onSelectStudent && eligibleStudents[currentIndex + 1]) {
      onSelectStudent(eligibleStudents[currentIndex + 1]);
    }
  }, [currentIndex, eligibleStudents, onSelectStudent]);

  // SSoT Universal Academic Identity Siswa
  const studentIdentity = useMemo(() => {
    return normalizeStudentIdentity({
      ...(selectedStudent || {}),
      ...(detailSiswa || {}),
      ...(placement?.Siswa || {}),
      ...(certDetail?.Siswa || {}),
    });
  }, [selectedStudent, detailSiswa, placement, certDetail]);

  const effectiveSettings = useMemo(() => {
    void settingsRevision;
    const merged = mergeSertifikatSettings(certDetail?.template_config);
    return {
      ...merged,
      templateVariant: previewTemplateOverride ?? merged.templateVariant,
      showLogoKiri: showLogoDaerah,
      showLogoKanan: showLogoSekolah,
    };
  }, [certDetail?.template_config, previewTemplateOverride, settingsRevision, showLogoDaerah, showLogoSekolah]);

  const isCustomLayout = effectiveSettings.templateVariant === 'CUSTOM_LAYOUT';
  const isClassicExtended = effectiveSettings.templateVariant === 'CLASSIC_EXTENDED';
  const isModernOrCustom =
    effectiveSettings.templateVariant === 'MODERN_NAVY_GOLD' ||
    effectiveSettings.templateVariant === 'CUSTOM_BLANKO' ||
    isCustomLayout;

  const activeCustomLayout = useMemo(
    () => effectiveSettings.customLayout || createDefaultCustomLayout('classic'),
    [effectiveSettings.customLayout]
  );

  // Susun data cetak sertifikat
  const certData: SertifikatPklPrintData | null = useMemo(() => {
    if (!selectedStudent) return null;

    const storedSettings = getStoredSertifikatSettings();
    const kotaSekolah =
      (rawSekolah as unknown as { kota?: string })?.kota ||
      tenantInfo?.city ||
      docSigners.city ||
      '';

    // Resolusi Titimangsa sesuai Pengaturan Hubin (Tahun Pelajaran spesifik atau global)
    const rawTglTerbit =
      certDetail?.referensi_sertifikat?.tanggal_terbit ||
      storedSettings.tanggal_terbit;

    let formattedTglTerbit = '';
    if (rawTglTerbit) {
      const parts = String(rawTglTerbit).split('-');
      if (parts.length === 3) {
        const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
        formattedTglTerbit = `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1]} ${parts[0]}`;
      } else {
        formattedTglTerbit = formatTanggalIndonesia(rawTglTerbit);
      }
    } else {
      formattedTglTerbit = docSigners.dateStr || formatTanggalIndonesia(new Date());
    }

    const tempatTerbit =
      certDetail?.referensi_sertifikat?.tempat_terbit ||
      kotaSekolah;

    const tglTerbit =
      effectiveSettings.overrideTanggalTerbit ||
      (tempatTerbit ? `${tempatTerbit}, ${formattedTglTerbit}` : formattedTglTerbit);

    const nomorSertifikat =
      (certDetail?.referensi_sertifikat?.nomor_surat || '').trim() || '-';

    const durasiJp =
      effectiveSettings.overrideDurasiJp ||
      certDetail?.referensi_sertifikat?.durasi_jp ||
      placement?.durasi_jp ||
      certDetail?.durasi_jp ||
      storedSettings.durasi_jp ||
      '';

    const assessmentMode = (
      certDetail?.assessment_mode ||
      storedSettings.assessment_mode ||
      'DUDI_ONLY'
    ) as 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';

    const kepsekNama =
      effectiveSettings.overrideKepalaSekolah ||
      certDetail?.referensi_sertifikat?.penandatangan_nama ||
      certDetail?.sekolah?.kepala_sekolah ||
      tenantInfo?.kepala_sekolah ||
      rawSekolah?.kepala_sekolah ||
      (docSigners.kepsek?.isAssigned ? docSigners.kepsek.personName : '') ||
      '';

    const kepsekNip =
      effectiveSettings.overrideNipKepala ||
      certDetail?.referensi_sertifikat?.penandatangan_nip ||
      certDetail?.sekolah?.nip_kepala ||
      tenantInfo?.nip_kepala ||
      (rawSekolah as unknown as { nip_kepala_sekolah?: string })?.nip_kepala_sekolah ||
      (docSigners.kepsek?.isAssigned ? docSigners.kepsek.nip : '') ||
      '';

    const toNullableNum = (v: unknown): number | null =>
      v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null;

    return {
      nomor_sertifikat: nomorSertifikat,
      durasi_jp: durasiJp,
      tanggal_terbit: tglTerbit,
      tanggal_mulai: placement?.tanggal_mulai || certDetail?.tanggal_mulai || null,
      tanggal_selesai: placement?.tanggal_selesai || certDetail?.tanggal_selesai || null,
      assessment_mode: assessmentMode,
      weight_dudi: certDetail?.weight_dudi ?? 70,
      weight_laporan: certDetail?.weight_laporan ?? 15,
      weight_sidang: certDetail?.weight_sidang ?? (assessmentMode === 'DUDI_SIDANG' ? 30 : 15),
      sekolah: {
        nama: certDetail?.sekolah?.nama || rawSekolah?.nama || tenantInfo?.name || '',
        alamat: certDetail?.sekolah?.alamat || rawSekolah?.alamat || tenantInfo?.address || '',
        kota: tempatTerbit,
        kode_pos: (rawSekolah as unknown as { kode_pos?: string })?.kode_pos || tenantInfo?.kode_pos || '',
        telepon: (rawSekolah as unknown as { telepon?: string })?.telepon || tenantInfo?.phone || '',
        email: (rawSekolah as unknown as { email?: string })?.email || tenantInfo?.email || '',
        website: (rawSekolah as unknown as { website?: string })?.website || tenantInfo?.website || '',
        kepala_sekolah: kepsekNama,
        nip_kepala: kepsekNip,
        nama_dinas_atas: tenantInfo?.nama_dinas_atas,
        nama_dinas_bawah: tenantInfo?.nama_dinas_bawah,
        nama_cabang_dinas: tenantInfo?.nama_cabang_dinas,
        print_header_lines: tenantInfo?.print_header_lines,
      },
      siswa: {
        nama_siswa: studentIdentity.nama,
        nis: studentIdentity.nis,
        nisn: studentIdentity.nisn,
        tempat_lahir: studentIdentity.tempatLahir,
        tanggal_lahir: studentIdentity.tanggalLahir,
        foto: studentIdentity.fotoUrl,
        program_keahlian: studentIdentity.programKeahlian,
        konsentrasi_keahlian: studentIdentity.jurusanNama,
        nama_kelas: studentIdentity.namaKelas,
      },
      mitra: {
        nama: certDetail?.Mitra?.nama || placement?.Mitra?.nama || placement?.mitra_nama || '-',
        alamat: certDetail?.Mitra?.alamat || placement?.alamat_dudi || placement?.Mitra?.alamat || '',
        penanggung_jawab_nama: certDetail?.penanggung_jawab_nama || placement?.penanggung_jawab_nama || certDetail?.Mitra?.pimpinan_nama || placement?.Mitra?.pimpinan_nama || placement?.Mitra?.pic_nama || '',
        penanggung_jawab_jabatan: effectiveSettings.overrideJabatan || placement?.penanggung_jawab_jabatan || certDetail?.Mitra?.pimpinan_jabatan || 'Pimpinan Perusahaan',
        instruktur_nama: certDetail?.instruktur_nama || placement?.instruktur_nama || certDetail?.Mitra?.pic_nama || placement?.Mitra?.pic_nama || certDetail?.Mitra?.pimpinan_nama || '',
      },
      pembimbing: {
        nama: certDetail?.pembimbing_nama || certDetail?.Pembimbing?.nama_guru || placement?.Pembimbing?.nama_guru || null,
        nip: certDetail?.pembimbing_nip || certDetail?.Pembimbing?.nip || placement?.Pembimbing?.nip || null,
      },
      penilaian: {
        hard_kompetensi_teknis: toNullableNum(certDetail?.hard_kompetensi_teknis ?? placement?.hard_kompetensi_teknis),
        hard_sop_k3lh: toNullableNum(certDetail?.hard_sop_k3lh ?? placement?.hard_sop_k3lh),
        hard_alur_bisnis: toNullableNum(certDetail?.hard_alur_bisnis ?? placement?.hard_alur_bisnis),
        soft_kedisiplinan: toNullableNum(certDetail?.soft_kedisiplinan ?? placement?.soft_kedisiplinan),
        soft_kerajinan_inisiatif: toNullableNum(certDetail?.soft_kerajinan_inisiatif ?? placement?.soft_kerajinan_inisiatif),
        soft_kerjasama: toNullableNum(certDetail?.soft_kerjasama ?? placement?.soft_kerjasama),
        soft_kejujuran: toNullableNum(certDetail?.soft_kejujuran ?? placement?.soft_kejujuran),
        soft_tanggung_jawab: toNullableNum(certDetail?.soft_tanggung_jawab ?? placement?.soft_tanggung_jawab),
        nilai_akhir_pkl: certDetail?.nilai_akhir_pkl ?? placement?.nilai_akhir_pkl ?? null,
        predikat_pkl: certDetail?.predikat_pkl || placement?.predikat_pkl || null,
        nilai_laporan: certDetail?.nilai_laporan ?? null,
        nilai_sidang: certDetail?.nilai_sidang ?? null,
        sidang_materi: (certDetail as unknown as { sidang_materi?: number | null })?.sidang_materi ?? (placement as unknown as { nilai_json?: { sidang_materi?: number | null } })?.nilai_json?.sidang_materi ?? null,
        sidang_komunikasi: (certDetail as unknown as { sidang_komunikasi?: number | null })?.sidang_komunikasi ?? (placement as unknown as { nilai_json?: { sidang_komunikasi?: number | null } })?.nilai_json?.sidang_komunikasi ?? null,
        sidang_portofolio: (certDetail as unknown as { sidang_portofolio?: number | null })?.sidang_portofolio ?? (placement as unknown as { nilai_json?: { sidang_portofolio?: number | null } })?.nilai_json?.sidang_portofolio ?? null,
        sidang_sikap: (certDetail as unknown as { sidang_sikap?: number | null })?.sidang_sikap ?? (placement as unknown as { nilai_json?: { sidang_sikap?: number | null } })?.nilai_json?.sidang_sikap ?? null,
      },
    };
  }, [selectedStudent, placement, certDetail, studentIdentity, rawSekolah, tenantInfo, docSigners, effectiveSettings]);

  const sharedTenantInfo = useMemo(
    () => ({
      name: tenantInfo?.name || certData?.sekolah?.nama,
      logo_url: tenantInfo?.logo_url || certData?.sekolah?.logo_url,
      logo_daerah_url: tenantInfo?.logo_daerah_url || certData?.sekolah?.logo_daerah,
      address: tenantInfo?.address || certData?.sekolah?.alamat,
      phone: tenantInfo?.phone || certData?.sekolah?.telepon,
      email: tenantInfo?.email || certData?.sekolah?.email,
      website: tenantInfo?.website || certData?.sekolah?.website,
      nama_dinas_atas: tenantInfo?.nama_dinas_atas,
      nama_dinas_bawah: tenantInfo?.nama_dinas_bawah,
      nama_cabang_dinas: tenantInfo?.nama_cabang_dinas,
      kode_pos: tenantInfo?.kode_pos || certData?.sekolah?.kode_pos,
      print_header_lines: tenantInfo?.print_header_lines,
    }),
    [tenantInfo, certData]
  );

  // Engine Tunggal PDF Resmi True WYSIWYG (dipakai identik oleh Cetak & Unduh PDF)
  const executeSingleSertifikatPdf = useCallback(
    async (mode: 'download' | 'print') => {
      if (isLockedOrBlocked || !certData || isExportingPdf || isPrintingPdf) {
        if (isLockedOrBlocked) {
          toast.error('Sertifikat PKL terkunci: siswa belum memenuhi syarat kelayakan cetak.');
        }
        return;
      }
      if (mode === 'print') setIsPrintingPdf(true);
      else setIsExportingPdf(true);

      try {
        if (isModernOrCustom && modernContainerRef.current) {
          const doc = await exportSertifikatDomToPdf(modernContainerRef.current);
          const customFilename = `Sertifikat_PKL_${certData.siswa.nama_siswa.replace(/\s+/g, '_')}.pdf`;
          const blobUrl = URL.createObjectURL(doc.output('blob'));
          if (mode === 'print') {
            printPdfBlobUrl(blobUrl, { fileName: customFilename });
          } else {
            downloadPdfBlobUrl(blobUrl, customFilename);
          }
          return;
        }
        const signerOptions = {
          showDudiName: effectiveSettings.showDudiName,
          showPicName: effectiveSettings.showPicName,
          overrideJabatan: effectiveSettings.overrideJabatan,
          kaprogName: orgSigners.kaprogName,
          kaprogNip: orgSigners.kaprogNip,
          wakaHubinName: orgSigners.wakaHubinName,
          wakaHubinNip: orgSigners.wakaHubinNip,
        };
        const frontSigners = resolveActivePklSigners(
          effectiveSettings.sigPreset,
          effectiveSettings.customSigners,
          certData,
          signerOptions
        );
        const backSigners = resolveActiveBackPklSigners(
          effectiveSettings.backSigPreset,
          effectiveSettings.backCustomSigners,
          certData,
          signerOptions
        );
        const { blobUrl, filename } = await generateSertifikatSinglePdf(certData, {
          logoDaerahBase64: showLogoDaerah ? logoDaerahBase64 : null,
          logoSekolahBase64: showLogoSekolah ? logoSekolahBase64 : null,
          showDudiName: effectiveSettings.showDudiName,
          showPicName: effectiveSettings.showPicName,
          picJabatan: effectiveSettings.overrideJabatan?.trim() || (isClassicExtended ? undefined : certData.mitra.penanggung_jawab_jabatan),
          frontSigners,
          backSigners,
          templateVariant: isClassicExtended ? 'CLASSIC_EXTENDED' : 'CLASSIC_FORMAL',
          showDefaultKop: effectiveSettings.showDefaultKop,
          customIntroText: effectiveSettings.customIntroText,
          customFooterNote: effectiveSettings.customFooterNote,
          periodeMulai: placement?.tanggal_mulai || certDetail?.tanggal_mulai,
          periodeSelesai: placement?.tanggal_selesai || certDetail?.tanggal_selesai,
        });
        if (mode === 'print') {
          printPdfBlobUrl(blobUrl, { fileName: filename });
        } else {
          downloadPdfBlobUrl(blobUrl, filename);
        }
      } catch (err) {
        console.error(`[SertifikatPklPrintModal] Gagal ${mode === 'print' ? 'mencetak' : 'mengunduh'} PDF:`, err);
        toast.error(`Gagal menyiapkan PDF Sertifikat PKL untuk ${mode === 'print' ? 'dicetak' : 'diunduh'}.`);
      } finally {
        if (mode === 'print') setIsPrintingPdf(false);
        else setIsExportingPdf(false);
      }
    },
    [certData, isLockedOrBlocked, isModernOrCustom, isClassicExtended, showLogoDaerah, showLogoSekolah, logoDaerahBase64, logoSekolahBase64, isExportingPdf, isPrintingPdf, effectiveSettings, orgSigners, placement?.tanggal_mulai, placement?.tanggal_selesai, certDetail?.tanggal_mulai, certDetail?.tanggal_selesai]
  );

  const handleDownloadPdf = useCallback(() => executeSingleSertifikatPdf('download'), [executeSingleSertifikatPdf]);
  const handlePrintPdf = useCallback(() => executeSingleSertifikatPdf('print'), [executeSingleSertifikatPdf]);

  const handleDownloadBatchPdf = useCallback(async () => {
    if (!eligibleStudents.length || isBatchExporting) {
      if (!eligibleStudents.length) {
        toast.error('Belum ada siswa yang memenuhi syarat cetak Sertifikat PKL.');
      }
      return;
    }
    setIsBatchExporting(true);
    setBatchProgressText(`Memuat sertifikat (${eligibleStudents.length})...`);
    try {
      const res = await hubinApi.getPenempatan({
        kelas_id: selectedKelas || undefined,
        limit: 200,
      } as any);
      const rawList = ((res as any)?.list || (res as any)?.data?.list || (res as any)?.data?.data || (res as any)?.data || []) as any[];
      const placementBySiswaId = new Map<string, any>();
      const placementByNis = new Map<string, any>();
      [...(Array.isArray(rawList) ? rawList : [])]
        .filter((p: any) => String(p?.status || '').toUpperCase() === 'SELESAI' && Number(p?.nilai_akhir_pkl ?? 0) >= 70)
        .forEach((p: any) => {
          const sid = p?.siswa_id || p?.Siswa?.id;
          const pNis = p?.Siswa?.nis || p?.nis;
          if (sid && !placementBySiswaId.has(sid)) placementBySiswaId.set(sid, p);
          if (pNis && !placementByNis.has(String(pNis))) placementByNis.set(String(pNis), p);
        });

      const items: SertifikatPklPrintData[] = eligibleStudents
        .map((st): SertifikatPklPrintData | null => {
          const pl = placementBySiswaId.get(st.id) || (st.nis ? placementByNis.get(String(st.nis)) : undefined);
          if (!pl) return null;
          const idNorm = normalizeStudentIdentity({ ...st, ...(pl?.Siswa || {}) });
          return {
            ...(certData || {}),
            nomor_sertifikat: pl?.nomor_sertifikat || certData?.nomor_sertifikat || '-',
            tanggal_terbit: certData?.tanggal_terbit || formatTanggalIndonesia(new Date()),
            tanggal_mulai: pl?.tanggal_mulai || null,
            tanggal_selesai: pl?.tanggal_selesai || null,
            siswa: {
              ...(certData?.siswa || {}),
              id: idNorm.id,
              nama_siswa: idNorm.nama,
              nis: idNorm.nis,
              nisn: idNorm.nisn,
              tempat_lahir: idNorm.tempatLahir,
              tanggal_lahir: idNorm.tanggalLahir,
              nama_kelas: idNorm.namaKelas,
              konsentrasi_keahlian: idNorm.jurusanNama,
              program_keahlian: idNorm.programKeahlian,
              foto: idNorm.fotoUrl || null,
            },
            mitra: {
              nama: pl?.Mitra?.nama || pl?.mitra_nama || 'DU/DI Mitra',
              alamat: pl?.alamat_dudi || pl?.Mitra?.alamat || '',
              penanggung_jawab_nama: pl?.penanggung_jawab_nama || pl?.Mitra?.pic_nama || '',
              penanggung_jawab_jabatan: pl?.penanggung_jawab_jabatan || pl?.Mitra?.pic_jabatan || 'Pimpinan Perusahaan',
              instruktur_nama: pl?.instruktur_nama || pl?.Mitra?.pic_nama || '',
            },
            pembimbing: {
              nama: pl?.Pembimbing?.nama_guru || null,
              nip: pl?.Pembimbing?.nip || null,
            },
            penilaian: {
              hard_kompetensi_teknis: pl?.hard_kompetensi_teknis ?? null,
              hard_sop_k3lh: pl?.hard_sop_k3lh ?? null,
              hard_alur_bisnis: pl?.hard_alur_bisnis ?? null,
              soft_kedisiplinan: pl?.soft_kedisiplinan ?? null,
              soft_kerajinan_inisiatif: pl?.soft_kerajinan_inisiatif ?? null,
              soft_kerjasama: pl?.soft_kerjasama ?? null,
              soft_kejujuran: pl?.soft_kejujuran ?? null,
              soft_tanggung_jawab: pl?.soft_tanggung_jawab ?? null,
              nilai_akhir_pkl: pl?.nilai_akhir_pkl ?? null,
              predikat_pkl: pl?.predikat_pkl || null,
              nilai_laporan: pl?.nilai_json?.nilai_laporan ?? pl?.nilai_laporan ?? null,
              nilai_sidang: pl?.nilai_json?.nilai_sidang ?? pl?.nilai_sidang ?? null,
              sidang_materi: pl?.nilai_json?.sidang_materi ?? null,
              sidang_komunikasi: pl?.nilai_json?.sidang_komunikasi ?? null,
              sidang_portofolio: pl?.nilai_json?.sidang_portofolio ?? null,
              sidang_sikap: pl?.nilai_json?.sidang_sikap ?? null,
            },
          } as SertifikatPklPrintData;
        })
        .filter((x): x is SertifikatPklPrintData => Boolean(x));

      if (items.length === 0) {
        toast.error('Tidak ada data penempatan PKL SELESAI yang siap cetak di kelas ini.');
        return;
      }

      const kelasNama = certData?.siswa?.nama_kelas || 'Sekelas';
      const { blobUrl, filename } = await generateSertifikatBatchPdf(
        items,
        kelasNama,
        (curr, total) => setBatchProgressText(`Menyusun ${curr}/${total}...`),
        {
          logoDaerahBase64: showLogoDaerah ? logoDaerahBase64 : null,
          logoSekolahBase64: showLogoSekolah ? logoSekolahBase64 : null,
          showDudiName: effectiveSettings.showDudiName,
          showPicName: effectiveSettings.showPicName,
          picJabatan: effectiveSettings.overrideJabatan || undefined,
          templateVariant: isClassicExtended ? 'CLASSIC_EXTENDED' : 'CLASSIC_FORMAL',
          showDefaultKop: effectiveSettings.showDefaultKop,
          customIntroText: effectiveSettings.customIntroText,
          customFooterNote: effectiveSettings.customFooterNote,
          resolveFrontSigners: (item) =>
            resolveActivePklSigners(
              effectiveSettings.sigPreset,
              effectiveSettings.customSigners,
              item,
              {
                showDudiName: effectiveSettings.showDudiName,
                showPicName: effectiveSettings.showPicName,
                overrideJabatan: effectiveSettings.overrideJabatan,
                kaprogName: orgSigners.kaprogName,
                kaprogNip: orgSigners.kaprogNip,
                wakaHubinName: orgSigners.wakaHubinName,
                wakaHubinNip: orgSigners.wakaHubinNip,
              }
            ),
          resolveBackSigners: (item) =>
            resolveActiveBackPklSigners(
              effectiveSettings.backSigPreset,
              effectiveSettings.backCustomSigners,
              item,
              {
                showDudiName: effectiveSettings.showDudiName,
                showPicName: effectiveSettings.showPicName,
                overrideJabatan: effectiveSettings.overrideJabatan,
                kaprogName: orgSigners.kaprogName,
                kaprogNip: orgSigners.kaprogNip,
                wakaHubinName: orgSigners.wakaHubinName,
                wakaHubinNip: orgSigners.wakaHubinNip,
              }
            ),
        }
      );
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.open(blobUrl, '_blank');
      toast.success(`PDF Sertifikat PKL Sekelas (${items.length} siswa layak) siap dicetak!`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyusun PDF Sertifikat PKL sekelas.');
    } finally {
      setIsBatchExporting(false);
      setBatchProgressText('');
    }
  }, [eligibleStudents, selectedKelas, certData, showLogoDaerah, showLogoSekolah, logoDaerahBase64, logoSekolahBase64, isBatchExporting, effectiveSettings, orgSigners, isClassicExtended]);

  if (!isOpen || !selectedStudent) return null;

  // Nilai & Predikat Rata-rata (tanpa angka dummy fallback)
  const p = certData?.penilaian;
  const hardScores = [p?.hard_kompetensi_teknis ?? 0, p?.hard_sop_k3lh ?? 0, p?.hard_alur_bisnis ?? 0];
  const softScores = [p?.soft_kedisiplinan ?? 0, p?.soft_kerajinan_inisiatif ?? 0, p?.soft_kerjasama ?? 0, p?.soft_kejujuran ?? 0, p?.soft_tanggung_jawab ?? 0];
  const validScoreList = [...hardScores, ...softScores].filter((v) => typeof v === 'number' && !Number.isNaN(v) && v > 0);
  const avgScore = validScoreList.length > 0 ? validScoreList.reduce((a, b) => a + b, 0) / validScoreList.length : 0;
  const finalNilai = p?.nilai_akhir_pkl ?? avgScore;
  const finalPredikat = p?.predikat_pkl ? p.predikat_pkl.toUpperCase() : getPredikatLabel(finalNilai);
  const isComposite = certData?.assessment_mode === 'COMPOSITE';
  const isDudiSidang = certData?.assessment_mode === 'DUDI_SIDANG';
  const hasSchoolEval = isComposite || isDudiSidang;
  const wDudi = certData?.weight_dudi ?? 70;
  const wLaporan = certData?.weight_laporan ?? 15;
  const wSidang = certData?.weight_sidang ?? (isDudiSidang ? 30 : 15);
  const backSheetPadding = isComposite
    ? '8mm 16mm 8mm 16mm'
    : isDudiSidang
    ? '10mm 16mm 9mm 16mm'
    : '12mm 18mm 10mm 18mm';
  const backTableTextClass = isComposite
    ? 'text-[7.8pt] leading-[1.2]'
    : isDudiSidang
    ? 'text-[8pt] leading-[1.25]'
    : 'text-[8.5pt] leading-[1.3]';
  const backCellPy = isComposite ? 'py-[0.7mm]' : isDudiSidang ? 'py-[1mm]' : 'py-[1.4mm]';
  const backThPy = isComposite ? 'py-[1mm]' : isDudiSidang ? 'py-[1.3mm]' : 'py-[1.6mm]';

  const tglLahirStr = certData?.siswa.tanggal_lahir ? formatTanggalIndonesia(certData.siswa.tanggal_lahir) : '';
  const tempatLahirStr = certData?.siswa.tempat_lahir || '';
  const ttl = tempatLahirStr && tglLahirStr
    ? `${tempatLahirStr}, ${tglLahirStr}`
    : (tempatLahirStr || tglLahirStr || '-');

  const rawMulai = placement?.tanggal_mulai || certDetail?.tanggal_mulai;
  const rawSelesai = placement?.tanggal_selesai || certDetail?.tanggal_selesai;
  const tglMulaiStr = rawMulai ? formatTanggalIndonesia(rawMulai) : '-';
  const tglSelesaiStr = rawSelesai ? formatTanggalIndonesia(rawSelesai) : '-';

  return (
    <>
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pratinjau Sertifikat Praktik Kerja Lapangan (PKL)"
      subtitle={`${selectedStudent.nama_siswa} (NIS: ${selectedStudent.nis || '-'}) • ${selectedStudent.nama_kelas || '-'}`}
      orientation="landscape"
      allowOrientationToggle={false}
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      templateLabel="Template:"
      templateOptions={[
        { id: 'CLASSIC_FORMAL', label: 'Klasik Formal' },
        { id: 'CLASSIC_EXTENDED', label: 'Klasik Lengkap' },
        { id: 'MODERN_NAVY_GOLD', label: 'Modern Navy-Gold' },
        { id: 'CUSTOM_BLANKO', label: 'Blanko Kustom' },
        { id: 'CUSTOM_LAYOUT', label: 'Desain Bebas (Editor)' },
      ]}
      selectedTemplate={effectiveSettings.templateVariant}
      onTemplateChange={async (id) => {
        const nextVariant = id as SertifikatTemplateVariant;
        setPreviewTemplateOverride(nextVariant);
        const nextSettings = { ...effectiveSettings, templateVariant: nextVariant };
        saveStoredSertifikatSettings(nextSettings);
        const effectiveTpId =
          (certDetail as any)?.tahun_pelajaran_id ||
          (placement as any)?.tahun_pelajaran_id ||
          tahunPelajaranId ||
          undefined;
        try {
          await hubinApi.updateSettings({
            ...(effectiveTpId ? { tahun_pelajaran_id: effectiveTpId } : {}),
            sertifikatTemplateConfig: nextSettings,
          });
          setSettingsRevision((v) => v + 1);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['hubin-sertifikat-data'] }),
            queryClient.invalidateQueries({ queryKey: ['sertifikat-pkl-data'] }),
            queryClient.invalidateQueries({ queryKey: ['hubin-settings-global'] }),
            queryClient.invalidateQueries({ queryKey: ['hubin-settings-summary'] }),
          ]);
          toast.success('Template sertifikat disimpan untuk Tahun Pelajaran ini.');
        } catch (err: any) {
          if (err?.response?.status === 403) {
            toast('Pratinjau sementara — hanya Admin/Hubin yang dapat mengubah template resmi.', { icon: 'ℹ️' });
          } else {
            toast.error('Gagal menyimpan perubahan template ke server.');
          }
        }
      }}
      extraActions={
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsVisualEditorOpen(true)}
            className="text-xs gap-1.5 h-8 px-2.5 font-semibold border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
            title="Buka Visual Drag & Drop Template Editor (simpan ke database)"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>Editor Template</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsTemplateSettingsOpen(true)}
            className="text-xs gap-1.5 h-8 px-2.5 font-semibold"
            title="Atur template permanen, preset & tambah TTD manual, upload blanko kustom, & margin cetak"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
            <span>Atur Template & TTD</span>
          </Button>
        </div>
      }
      batchTotal={eligibleStudents.length}
      batchCurrentIndex={currentIndex}
      onPrevBatch={currentIndex > 0 ? handlePrevBatch : undefined}
      onNextBatch={currentIndex < eligibleStudents.length - 1 ? handleNextBatch : undefined}
      onPrint={isLockedOrBlocked ? undefined : handlePrintPdf}
      printButtonText={isPrintingPdf ? 'Menyiapkan...' : 'Cetak'}
      onDownloadPdf={isLockedOrBlocked ? undefined : handleDownloadPdf}
      downloadPdfText={isExportingPdf ? 'Menyusun PDF...' : 'Unduh PDF'}
      onDownloadBatchPdf={eligibleStudents.length > 1 ? handleDownloadBatchPdf : undefined}
      isBatchDownloading={isBatchExporting}
      batchDownloadButtonText={batchProgressText || `Cetak Sekaligus (${eligibleStudents.length})`}
      size="5xl"
    >
      <div className="flex flex-col gap-10 items-center w-full py-4 print:py-0 print:gap-0">
        {isLoadingPenempatan && (
          <div className="flex items-center gap-2 p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-medium text-indigo-700 dark:text-indigo-300 w-full max-w-[297mm]">
            <Loader2 size={16} className="animate-spin shrink-0" />
            <span>Memuat data penempatan dan nilai sertifikat PKL...</span>
          </div>
        )}

        {!isLoadingPenempatan && isLockedOrBlocked ? (
          <div className="w-full max-w-2xl p-5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl space-y-3 text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2.5 font-bold text-sm">
              <AlertCircle size={18} className="shrink-0 text-rose-600 dark:text-rose-400" />
              <span>Sertifikat PKL Belum Memenuhi Syarat Cetak</span>
            </div>
            <p className="text-xs leading-relaxed">
              {(certDetailError as any)?.response?.data?.message ||
                selectedStudent?.dokumen_eligibility?.sertifikat_pkl?.reason ||
                'Siswa belum menyelesaikan seluruh syarat penilaian dan status PKL.'}
            </p>
            {selectedStudent?.pkl_readiness?.missing_items &&
              selectedStudent.pkl_readiness.missing_items.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-xs font-medium">
                  {selectedStudent.pkl_readiness.missing_items.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
          </div>
        ) : (
        <>

        {isCustomLayout && certData ? (
          <div ref={modernContainerRef} className="flex flex-col gap-10 items-center w-full print:gap-0">
            <PrintDocumentSheet
              orientation="landscape"
              style={{ padding: 0 }}
              className="bg-white border-none shadow-2xl print:shadow-none print:m-0 flex items-center justify-center overflow-hidden"
            >
              <SertifikatCustomSheet
                page={activeCustomLayout.front}
                certData={certData}
                tenantInfo={sharedTenantInfo}
                settings={effectiveSettings}
                orgSigners={orgSigners}
                periodeMulai={rawMulai}
                periodeSelesai={rawSelesai}
              />
            </PrintDocumentSheet>

            <PrintDocumentSheet
              orientation="landscape"
              style={{ padding: 0 }}
              className="bg-white border-none shadow-2xl print:shadow-none print:m-0 flex items-center justify-center overflow-hidden"
            >
              <SertifikatCustomSheet
                page={activeCustomLayout.back}
                certData={certData}
                tenantInfo={sharedTenantInfo}
                settings={effectiveSettings}
                orgSigners={orgSigners}
                periodeMulai={rawMulai}
                periodeSelesai={rawSelesai}
              />
            </PrintDocumentSheet>
          </div>
        ) : isClassicExtended && certData ? (
          <div ref={modernContainerRef} className="flex flex-col gap-10 items-center w-full print:gap-0">
            <PrintDocumentSheet
              orientation="landscape"
              style={{ padding: 0 }}
              className="bg-white border-none shadow-2xl print:shadow-none print:m-0 flex items-center justify-center overflow-hidden"
            >
              <SertifikatPklClassicExtendedFrontSheet
                certData={certData}
                settings={effectiveSettings}
                tenantInfo={sharedTenantInfo}
                orgSigners={orgSigners}
                periodeMulai={rawMulai}
                periodeSelesai={rawSelesai}
              />
            </PrintDocumentSheet>

            <PrintDocumentSheet
              orientation="landscape"
              style={{ padding: 0 }}
              className="bg-white border-none shadow-2xl print:shadow-none print:m-0 flex items-center justify-center overflow-hidden"
            >
              <SertifikatPklClassicExtendedBackSheet
                certData={certData}
                settings={effectiveSettings}
                tenantInfo={sharedTenantInfo}
                orgSigners={orgSigners}
                periodeMulai={rawMulai}
                periodeSelesai={rawSelesai}
              />
            </PrintDocumentSheet>
          </div>
        ) : isModernOrCustom && certData ? (
          <div ref={modernContainerRef} className="flex flex-col gap-10 items-center w-full print:gap-0">
            <PrintDocumentSheet
              orientation="landscape"
              style={{ padding: 0 }}
              className="bg-white border-none shadow-2xl print:shadow-none print:m-0 flex items-center justify-center overflow-hidden"
            >
              <SertifikatPklModernFrontSheet
                certData={certData}
                settings={effectiveSettings}
                tenantInfo={sharedTenantInfo}
                orgSigners={orgSigners}
                periodeMulai={rawMulai}
                periodeSelesai={rawSelesai}
              />
            </PrintDocumentSheet>

            <PrintDocumentSheet
              orientation="landscape"
              style={{ padding: 0 }}
              className="bg-white border-none shadow-2xl print:shadow-none print:m-0 flex items-center justify-center overflow-hidden"
            >
              <SertifikatPklModernBackSheet
                certData={certData}
                settings={effectiveSettings}
                tenantInfo={sharedTenantInfo}
                orgSigners={orgSigners}
                periodeMulai={rawMulai}
                periodeSelesai={rawSelesai}
              />
            </PrintDocumentSheet>
          </div>
        ) : (
        <>
        {/* ═════════════════════════════════════════════════════════════ */}
        {/* LEMBAR 1: PIAGAM SERTIFIKAT PKL MUKA DEPAN (A4 LANDSCAPE)     */}
        {/* ═════════════════════════════════════════════════════════════ */}
        <PrintDocumentSheet
          orientation="landscape"
          style={{ padding: '12mm 16mm 10mm 16mm' }}
          className="bg-white text-black font-sans select-none border-none shadow-2xl print:shadow-none print:m-0"
        >
          <div className="w-full h-full flex flex-col justify-between text-black font-sans">
            <div>
              {/* Kop Surat Resmi */}
              <PrintHeader
                showLogoDaerah={showLogoDaerah}
                showLogoSekolah={showLogoSekolah}
                className="mb-1"
              />

              {/* Judul Piagam & Nomor */}
              <div className="text-center my-[3mm]">
                <h1 className="font-bold text-[13pt] text-black tracking-[0.5px] uppercase underline decoration-black decoration-[1.5px] underline-offset-4 inline-block">
                  SERTIFIKAT PRAKTIK KERJA LAPANGAN
                </h1>
                <div className="text-[9pt] font-normal text-black mt-1">
                  Nomor : {certData?.nomor_sertifikat}
                </div>
              </div>

              {/* Kalimat Pembuka */}
              <div className="text-[9.5pt] text-left text-black mt-2 mb-2">
                Kepala {certData?.sekolah?.nama} menerangkan bahwa :
              </div>

              {/* Biodata Siswa Menggunakan UniversalStudentIdentity */}
              <div className="w-full pl-[6mm] mb-[3mm]">
                <UniversalStudentIdentity
                  identityOverride={{
                    ...studentIdentity,
                    sekolahAsal: certData?.sekolah?.nama || studentIdentity.sekolahAsal,
                  }}
                  mode="print"
                  variant="print_kv"
                  fields={['nama', 'ttl', 'nis_nisn', 'program_keahlian', 'konsentrasi_keahlian', 'sekolah_asal']}
                />
              </div>

              {/* Paragraf Keterangan Pelaksanaan */}
              <div className="text-[9.5pt] leading-relaxed text-justify text-black mb-[4mm]">
                Telah melaksanakan Praktik Kerja Lapangan (PKL) selama{' '}
                <span className="font-bold">{certData?.durasi_jp}</span> jam pada tanggal{' '}
                <span className="font-bold">{tglMulaiStr}</span> s.d{' '}
                <span className="font-bold">{tglSelesaiStr}</span> di{' '}
                <span className="font-bold uppercase">{certData?.mitra.nama}</span> dengan predikat{' '}
                <span className="font-bold uppercase tracking-wider">"{finalPredikat}"</span>.
              </div>
            </div>

            {/* Blok Bawah: Pas Foto & Tanda Tangan Bipartit / Custom TTD */}
            {effectiveSettings.sigPreset === 'CUSTOM' ||
            effectiveSettings.sigPreset === '3_PIHAK_HUBIN_KEPSEK_DUDI' ||
            effectiveSettings.sigPreset === '3_PIHAK_KAPROG_KEPSEK_DUDI' ||
            effectiveSettings.sigPreset === '2_PIHAK_KEPSEK_KAPROG' ? (
              <div className="w-full px-[4mm]">
                <PklSignaturesBlock
                  signers={resolveActivePklSigners(
                    effectiveSettings.sigPreset,
                    effectiveSettings.customSigners,
                    certData,
                    {
                      showDudiName: effectiveSettings.showDudiName,
                      showPicName: effectiveSettings.showPicName,
                      overrideJabatan: effectiveSettings.overrideJabatan,
                      kaprogName: orgSigners.kaprogName,
                      kaprogNip: orgSigners.kaprogNip,
                      wakaHubinName: orgSigners.wakaHubinName,
                      wakaHubinNip: orgSigners.wakaHubinNip,
                    }
                  )}
                  tanggalTerbit={certData?.tanggal_terbit || ''}
                  variant="classic"
                />
              </div>
            ) : (
            <div className="flex justify-between items-end w-full text-[9pt] leading-tight text-black px-[4mm]">
              {/* Tanda Tangan Pimpinan Industri (Kiri) */}
              <div className="w-[70mm] text-center">
                <div>Mengetahui,</div>
                <div className="font-medium">{certData?.mitra.penanggung_jawab_jabatan || 'Pimpinan Perusahaan'}</div>
                <div className="font-bold uppercase text-[8.5pt] mt-0.5 truncate">{certData?.mitra.nama}</div>
                <div className="h-[20mm]" />
                <div className="font-bold underline decoration-black decoration-[1px] underline-offset-2">
                  {certData?.mitra.penanggung_jawab_nama}
                </div>
              </div>

              {/* Kotak Pas Foto Siswa (Tengah) Menggunakan Universal Photo Subsystem */}
              <div className="mx-auto shrink-0">
                <UniversalStudentIdentity
                  identityOverride={studentIdentity}
                  mode="print"
                  showPhoto={true}
                  photoSizeMm={{ width: 28, height: 36 }}
                  variant="photo_only"
                  fields={[]}
                />
              </div>

              {/* Tanda Tangan Kepala Sekolah (Kanan) Menggunakan Universal Signature Engine */}
              <div className="w-[70mm] text-center">
                <UniversalDocumentSignatures
                  layout="single_kepsek"
                  tahunPelajaranId={tahunPelajaranId}
                  overrideSignerRight={{
                    topDate: certData?.tanggal_terbit,
                    personName: certData?.sekolah?.kepala_sekolah,
                    nip: certData?.sekolah?.nip_kepala,
                  }}
                  spacingHeightMm={23}
                />
              </div>
            </div>
            )}
          </div>
        </PrintDocumentSheet>

        {/* ═════════════════════════════════════════════════════════════ */}
        {/* LEMBAR 2: TRANSKRIP DAFTAR NILAI PKL (A4 LANDSCAPE)           */}
        {/* ═════════════════════════════════════════════════════════════ */}
        <PrintDocumentSheet
          orientation="landscape"
          style={{ padding: backSheetPadding }}
          className="bg-white text-black font-sans select-none border-none shadow-2xl print:shadow-none print:m-0 overflow-hidden"
        >
          <div className="w-full h-full flex flex-col justify-between text-black font-sans">
            <div>
              {/* Judul Halaman Belakang */}
              <div className={`text-center ${hasSchoolEval ? 'mb-[2.5mm]' : 'mb-[4mm]'}`}>
                <h1 className={`font-bold ${isComposite ? 'text-[11.5pt]' : isDudiSidang ? 'text-[12pt]' : 'text-[13pt]'} text-black tracking-[0.5px] uppercase`}>
                  DAFTAR NILAI PRAKTIK KERJA LAPANGAN
                </h1>
              </div>

              {/* Identitas Singkat Siswa & Industri (2 Kolom Kompak saat Evaluasi Sekolah aktif agar tidak meluber) */}
              {hasSchoolEval ? (
                <div className="grid grid-cols-2 gap-x-6 text-[8.5pt] leading-tight text-black mb-[2mm]">
                  <div className="grid grid-cols-[36mm_3mm_1fr] gap-y-0.5">
                    <div>Nama Siswa</div>
                    <div className="text-center">:</div>
                    <div className="font-bold uppercase truncate">{studentIdentity.nama}</div>
                    <div>NIS / NISN</div>
                    <div className="text-center">:</div>
                    <div className="truncate">{studentIdentity.nis || studentIdentity.nisn || '-'}</div>
                  </div>
                  <div className="grid grid-cols-[40mm_3mm_1fr] gap-y-0.5">
                    <div>Konsentrasi Keahlian</div>
                    <div className="text-center">:</div>
                    <div className="truncate">{studentIdentity.jurusanNama || '-'}</div>
                    <div>Perusahaan / Instansi</div>
                    <div className="text-center">:</div>
                    <div className="font-bold uppercase truncate">{certData?.mitra.nama}</div>
                  </div>
                </div>
              ) : (
                <div className="w-full text-[9pt] leading-tight text-black mb-[3mm]">
                  <UniversalStudentIdentity
                    identityOverride={studentIdentity}
                    mode="print"
                    variant="print_kv"
                    fields={['nama', 'nis', 'konsentrasi_keahlian']}
                  />
                  <table className="table-fixed border-collapse">
                    <tbody>
                      <tr>
                        <td className="w-[45mm] py-0.5">Nama Perusahaan/Instansi</td>
                        <td className="w-[4mm] py-0.5 text-center">:</td>
                        <td className="py-0.5 font-bold uppercase">{certData?.mitra.nama}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Tabel Penilaian Kompetensi PKL */}
              <div className="w-full">
                <table className={`w-full table-fixed border-collapse border border-black text-black ${backTableTextClass}`}>
                  <colgroup>
                    <col className="w-[12mm]" />
                    <col className="w-[185mm]" />
                    <col className="w-[28mm]" />
                    <col className="w-[28mm]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#d2d2d2] border-b border-black font-bold">
                      <th className={`${backThPy} text-center border-r border-black font-bold text-black`}>No</th>
                      <th className={`${backThPy} px-[2.5mm] text-center border-r border-black font-bold text-black`}>Aspek Penilaian</th>
                      <th className={`${backThPy} text-center border-r border-black font-bold text-black`}>Nilai</th>
                      <th className={`${backThPy} text-center font-bold text-black`}>Predikat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* HARD SKILL */}
                    <tr className="bg-white border-t border-b border-black font-bold">
                      <td className={`${backCellPy} text-center border-r border-black`}>A</td>
                      <td colSpan={3} className={`${backCellPy} px-[2.5mm] text-left`}>HARD SKILL</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>1</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Kompetensi Teknis</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{hardScores[0]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(hardScores[0])}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>2</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Penerapan SOP dan K3LH</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{hardScores[1]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(hardScores[1])}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>3</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Memahami Alur Bisnis</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{hardScores[2]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(hardScores[2])}</td>
                    </tr>

                    {/* SOFT SKILL */}
                    <tr className="bg-white border-t border-b border-black font-bold">
                      <td className={`${backCellPy} text-center border-r border-black`}>B</td>
                      <td colSpan={3} className={`${backCellPy} px-[2.5mm] text-left`}>SOFT SKILL</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>1</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Kedisiplinan</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{softScores[0]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(softScores[0])}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>2</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Kerajinan, Inisiatif & Kreatifitas</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{softScores[1]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(softScores[1])}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>3</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Kerjasama (Team Work)</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{softScores[2]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(softScores[2])}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>4</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Kejujuran</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{softScores[3]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(softScores[3])}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className={`${backCellPy} text-center border-r border-black`}>5</td>
                      <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Tanggung Jawab</td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold`}>{softScores[4]}</td>
                      <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(softScores[4])}</td>
                    </tr>

                    {/* C. EVALUASI AKADEMIK SEKOLAH (DUDI_SIDANG / COMPOSITE) */}
                    {hasSchoolEval && (
                      <>
                        <tr className="bg-white border-t border-b border-black font-bold">
                          <td className={`${backCellPy} text-center border-r border-black`}>C</td>
                          <td colSpan={3} className={`${backCellPy} px-[2.5mm] text-left`}>
                            EVALUASI AKADEMIK SEKOLAH (DUDI {wDudi}%{isComposite ? ` | Laporan ${wLaporan}%` : ''} | Sidang {wSidang}%)
                          </td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className={`${backCellPy} text-center border-r border-black`}>1</td>
                          <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Nilai Rata-Rata DUDI (Hard + Soft Skill)</td>
                          <td className={`${backCellPy} text-center border-r border-black font-bold`}>{avgScore.toFixed(2)}</td>
                          <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(avgScore)}</td>
                        </tr>
                        {isComposite && (
                          <tr className="border-b border-black">
                            <td className={`${backCellPy} text-center border-r border-black`}>2</td>
                            <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Laporan Praktik Kerja Lapangan (Bobot {wLaporan}%)</td>
                            <td className={`${backCellPy} text-center border-r border-black font-bold`}>
                              {p?.nilai_laporan != null ? p.nilai_laporan : '-'}
                            </td>
                            <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(p?.nilai_laporan ?? null)}</td>
                          </tr>
                        )}
                        <tr className="border-b border-black">
                          <td className={`${backCellPy} text-center border-r border-black`}>{isComposite ? '3' : '2'}</td>
                          <td className={`${backCellPy} px-[2.5mm] text-left border-r border-black`}>Sidang / Presentasi PKL (Bobot {wSidang}%)</td>
                          <td className={`${backCellPy} text-center border-r border-black font-bold`}>
                            {p?.nilai_sidang != null ? p.nilai_sidang : '-'}
                          </td>
                          <td className={`${backCellPy} text-center font-bold`}>{getPredikatHuruf(p?.nilai_sidang ?? null)}</td>
                        </tr>
                      </>
                    )}

                    {/* NILAI AKHIR */}
                    <tr className="bg-[#f0f0f0] border-t-2 border-black font-bold">
                      <td colSpan={2} className={`${backCellPy} px-[2.5mm] text-center border-r border-black font-bold`}>
                        NILAI RATA - RATA AKHIR
                      </td>
                      <td className={`${backCellPy} text-center border-r border-black font-bold ${isComposite ? 'text-[8pt]' : 'text-[9pt]'}`}>
                        {finalNilai.toFixed(1)}
                      </td>
                      <td className={`${backCellPy} text-center font-bold ${isComposite ? 'text-[8pt]' : 'text-[9pt]'}`}>
                        {finalPredikat}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tanda Tangan Halaman Belakang (Mengikuti Pengaturan Preset & Manual Halaman Belakang) */}
            <div className={`w-full px-[4mm] ${hasSchoolEval ? 'mt-[2.5mm]' : 'mt-[4mm]'}`}>
              <PklSignaturesBlock
                signers={resolveActiveBackPklSigners(
                  effectiveSettings.backSigPreset,
                  effectiveSettings.backCustomSigners,
                  certData,
                  {
                    showDudiName: effectiveSettings.showDudiName,
                    showPicName: effectiveSettings.showPicName,
                    overrideJabatan: effectiveSettings.overrideJabatan,
                    kaprogName: orgSigners.kaprogName,
                    kaprogNip: orgSigners.kaprogNip,
                    wakaHubinName: orgSigners.wakaHubinName,
                    wakaHubinNip: orgSigners.wakaHubinNip,
                  }
                )}
                tanggalTerbit={certData?.tanggal_terbit || ''}
                variant="classic"
                dense={hasSchoolEval}
              />
            </div>
          </div>
        </PrintDocumentSheet>
        </>
        )}
        </>
        )}
      </div>
    </UniversalDocumentModal>

    {isTemplateSettingsOpen && (
      <PengaturanCetakSertifikatModal
        isOpen={isTemplateSettingsOpen}
        onClose={() => setIsTemplateSettingsOpen(false)}
        tahunPelajaranId={
          (certDetail as any)?.tahun_pelajaran_id ||
          (placement as any)?.tahun_pelajaran_id ||
          tahunPelajaranId ||
          undefined
        }
        currentSettings={effectiveSettings}
        onSave={() => {
          setPreviewTemplateOverride(null);
          setSettingsRevision((v) => v + 1);
          queryClient.invalidateQueries({ queryKey: ['hubin-sertifikat-data'] });
        }}
        onOpenVisualEditor={() => setIsVisualEditorOpen(true)}
      />
    )}

    {isVisualEditorOpen && (
      <SertifikatTemplateEditorModal
        isOpen={isVisualEditorOpen}
        onClose={() => setIsVisualEditorOpen(false)}
        currentSettings={effectiveSettings}
        onSaved={() => {
          setPreviewTemplateOverride('CUSTOM_LAYOUT');
          setSettingsRevision((v) => v + 1);
          queryClient.invalidateQueries({ queryKey: ['hubin-sertifikat-data'] });
        }}
        previewCertData={certData}
        tenantInfo={sharedTenantInfo}
        periodeMulai={rawMulai}
        periodeSelesai={rawSelesai}
      />
    )}
    </>
  );
});

SertifikatPklPrintModal.displayName = 'SertifikatPklPrintModal';
