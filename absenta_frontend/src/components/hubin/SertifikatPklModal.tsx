import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  Award, 
  Printer, 
  Download, 
  X, 
  FileText, 
  Layers, 
  CheckCircle2, 
  Loader2,
  Building2,
  ShieldCheck,
  UserCheck,
  SlidersHorizontal,
  LayoutTemplate,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { PrintHeader, SendDocumentWaButton } from '../ui/PrintHeader';
import { hubinApi } from '../../api/hubin.api';
import { getMyTenant } from '../../api/tenants.api';
import { useAuthStore } from '../../store/authStore';
import { useDocumentSigners } from '../../hooks/useDocumentSigners';
import { 
  generateSertifikatPdf, 
  buildSidangAspectRows,
  formatTanggalIndonesia, 
  getPredikatHuruf, 
  getPredikatLabel, 
  SertifikatPklPrintData 
} from '../../utils/print/modules/pdfSertifikatPkl';
import { resolveCoverImageBase64 } from '../../utils/print/rapor/raporShared';
import { formatNip, normalizeStudentIdentity } from '../../utils/academic/academicIdentityNormalizer';
import { resolveProfilePhotoUrl } from '../../lib/utils';
import { 
  PengaturanCetakSertifikatModal, 
  SertifikatPklPrintSettings, 
  type SertifikatTemplateVariant,
  getStoredSertifikatSettings, 
  mergeSertifikatSettings,
  saveStoredSertifikatSettings 
} from './PengaturanCetakSertifikatModal';
import {
  SertifikatPklModernFrontSheet,
  SertifikatPklModernBackSheet,
  exportSertifikatDomToPdf,
} from './SertifikatPklModernSheets';
import {
  SertifikatPklClassicExtendedFrontSheet,
  SertifikatPklClassicExtendedBackSheet,
} from './SertifikatPklClassicExtendedSheets';
import {
  PklSignaturesBlock,
  resolveActivePklSigners,
  resolveActiveBackPklSigners,
} from './PklSignaturesBlock';
import { SertifikatCustomSheet } from './sertifikat-editor/SertifikatCustomSheet';
import { SertifikatTemplateEditorModal } from './sertifikat-editor/SertifikatTemplateEditorModal';
import { createDefaultCustomLayout } from './sertifikat-editor/sertifikatLayoutSchema';
import { toast } from 'sonner';

interface SertifikatPklModalProps {
  isOpen: boolean;
  onClose: () => void;
  siswaPklId: string;
  defaultData?: any;
}

export const SertifikatPklModal: React.FC<SertifikatPklModalProps> = React.memo(({
  isOpen,
  onClose,
  siswaPklId,
  defaultData,
}) => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'ALL' | 'FRONT' | 'BACK'>('ALL');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isVisualEditorOpen, setIsVisualEditorOpen] = useState(false);
  const [settings, setSettings] = useState<SertifikatPklPrintSettings>(() => getStoredSertifikatSettings());
  const modernPreviewRef = useRef<HTMLDivElement>(null);

  const isCustomLayout = settings.templateVariant === 'CUSTOM_LAYOUT';
  const isClassicExtended = settings.templateVariant === 'CLASSIC_EXTENDED';
  const isModernOrCustom =
    settings.templateVariant === 'MODERN_NAVY_GOLD' ||
    settings.templateVariant === 'CUSTOM_BLANKO' ||
    isCustomLayout;

  const activeCustomLayout = useMemo(
    () => settings.customLayout || createDefaultCustomLayout('classic'),
    [settings.customLayout]
  );

  const showDudiName = settings.showDudiName;
  const showPicName = settings.showPicName;
  const showLogoKanan = settings.showLogoKanan;

  const updateSettings = (newSettings: SertifikatPklPrintSettings) => {
    setSettings(newSettings);
    saveStoredSertifikatSettings(newSettings);
    queryClient.invalidateQueries({ queryKey: ['sertifikat-pkl-data'] });
    queryClient.invalidateQueries({ queryKey: ['hubin-sertifikat-data'] });
    queryClient.invalidateQueries({ queryKey: ['hubin-settings-global'] });
  };

  const handleQuickTemplateChange = async (nextVariant: SertifikatTemplateVariant) => {
    const next: SertifikatPklPrintSettings = { ...settings, templateVariant: nextVariant };
    setSettings(next);
    saveStoredSertifikatSettings(next);
    const tpId = pklData?.tahun_pelajaran_id || defaultData?.tahun_pelajaran_id || undefined;
    try {
      await hubinApi.updateSettings({
        ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
        sertifikatTemplateConfig: next,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sertifikat-pkl-data'] }),
        queryClient.invalidateQueries({ queryKey: ['hubin-sertifikat-data'] }),
        queryClient.invalidateQueries({ queryKey: ['hubin-settings-global'] }),
        queryClient.invalidateQueries({ queryKey: ['hubin-settings-summary'] }),
      ]);
      toast.success('Template sertifikat disimpan untuk Tahun Pelajaran ini.');
    } catch (err: any) {
      if (err?.response?.status === 403) {
        toast.info('Pratinjau sementara (hanya Admin/Hubin yang dapat mengubah template resmi).');
      } else {
        toast.warning('Gagal menyimpan template ke server.');
      }
    }
  };

  const handleQuickToggle = (key: keyof SertifikatPklPrintSettings) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveStoredSertifikatSettings(next);
      return next;
    });
  };

  // Tenant Query for Centralized Kop Surat (PrintHeader)
  const { user } = useAuthStore();
  const { data: tenantRes } = useQuery({
    queryKey: ['tenant-details', user?.tenant_id],
    queryFn: () => getMyTenant(),
    enabled: isOpen && !!user?.tenant_id,
  });

  const tenantData = (tenantRes as any)?.data || tenantRes || user?.tenant;

  // Fetch full details from backend
  const { data: certResponse, isLoading } = useQuery({
    queryKey: ['sertifikat-pkl-data', siswaPklId],
    queryFn: () => hubinApi.getSertifikatPklData(siswaPklId),
    enabled: isOpen && Boolean(siswaPklId),
  });

  const pklData = certResponse?.data || certResponse || defaultData;

  const resolvedJurusanId =
    pklData?.Siswa?.jurusan_id ||
    pklData?.Siswa?.Jurusan?.id ||
    defaultData?.Siswa?.jurusan_id ||
    undefined;
  const docSigners = useDocumentSigners({ jurusanId: resolvedJurusanId });
  const orgSigners = useMemo(
    () => ({
      kaprogName: docSigners.kaprog?.isAssigned ? docSigners.kaprog.personName : undefined,
      kaprogNip: docSigners.kaprog?.isAssigned ? docSigners.kaprog.nip : undefined,
      wakaHubinName: docSigners.wakaHubin?.isAssigned ? docSigners.wakaHubin.personName : undefined,
      wakaHubinNip: docSigners.wakaHubin?.isAssigned ? docSigners.wakaHubin.nip : undefined,
    }),
    [docSigners.kaprog, docSigners.wakaHubin]
  );

  useEffect(() => {
    if (pklData?.template_config && typeof pklData.template_config === 'object') {
      const merged = mergeSertifikatSettings(pklData.template_config);
      setSettings(merged);
      saveStoredSertifikatSettings(merged);
    }
  }, [pklData?.template_config]);

  // Centralized Tenant Kop Configuration
  const tenantInfoForKop = useMemo(() => {
    const rawSekolah = pklData?.sekolah || {};
    return {
      name: tenantData?.name || rawSekolah?.nama || pklData?.Tenant?.name || '',
      logo_url: settings.showLogoKanan ? (tenantData?.logo_url || rawSekolah?.logo_url || pklData?.Tenant?.logo_url || undefined) : undefined,
      logo_daerah_url: settings.showLogoKiri !== false ? (tenantData?.logo_daerah_url || rawSekolah?.logo_daerah || undefined) : undefined,
      address: tenantData?.address || rawSekolah?.alamat || '',
      phone: tenantData?.phone || rawSekolah?.telepon || '',
      email: tenantData?.email || rawSekolah?.email || '',
      website: tenantData?.website || rawSekolah?.website || '',
      nama_dinas_atas: tenantData?.nama_dinas_atas || rawSekolah?.nama_dinas_atas || '',
      nama_dinas_bawah: tenantData?.nama_dinas_bawah || rawSekolah?.nama_dinas_bawah || '',
      nama_cabang_dinas: tenantData?.nama_cabang_dinas || rawSekolah?.nama_cabang_dinas || '',
      kode_pos: tenantData?.kode_pos || rawSekolah?.kode_pos || '',
      print_header_lines: tenantData?.print_header_lines || undefined,
    };
  }, [tenantData, pklData?.sekolah, pklData?.Tenant, settings.showLogoKanan, settings.showLogoKiri]);

  // Resolve structured data
  const certData: SertifikatPklPrintData = useMemo(() => {
    const rawSiswa = pklData?.Siswa || defaultData?.Siswa || {};
    const rawMitra = pklData?.Mitra || defaultData?.Mitra || {};
    const rawSekolah = pklData?.sekolah || {};
    const normalizedSiswa = normalizeStudentIdentity({ ...defaultData, ...rawSiswa });

    const toNullableNum = (v: unknown): number | null =>
      v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null;

    const hardTeknis = toNullableNum(pklData?.hard_kompetensi_teknis ?? defaultData?.hard_kompetensi_teknis);
    const hardK3lh = toNullableNum(pklData?.hard_sop_k3lh ?? defaultData?.hard_sop_k3lh);
    const hardBisnis = toNullableNum(pklData?.hard_alur_bisnis ?? defaultData?.hard_alur_bisnis);

    const softDisiplin = toNullableNum(pklData?.soft_kedisiplinan ?? defaultData?.soft_kedisiplinan);
    const softInisiatif = toNullableNum(pklData?.soft_kerajinan_inisiatif ?? defaultData?.soft_kerajinan_inisiatif);
    const softKerjasama = toNullableNum(pklData?.soft_kerjasama ?? defaultData?.soft_kerjasama);
    const softJujur = toNullableNum(pklData?.soft_kejujuran ?? defaultData?.soft_kejujuran);
    const softTanggungJawab = toNullableNum(pklData?.soft_tanggung_jawab ?? defaultData?.soft_tanggung_jawab);

    const scores = [hardTeknis, hardK3lh, hardBisnis, softDisiplin, softInisiatif, softKerjasama, softJujur, softTanggungJawab].filter(
      (v): v is number => typeof v === 'number' && !Number.isNaN(v) && v > 0
    );
    const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;

    const refSertifikat = (pklData as unknown as { referensi_sertifikat?: Record<string, any> })?.referensi_sertifikat;
    const nomorResmi =
      (refSertifikat?.nomor_surat || '').trim() || '-';
    const durasiResmi =
      settings.overrideDurasiJp ||
      (refSertifikat?.durasi_jp ? String(refSertifikat.durasi_jp) : '') ||
      (pklData?.durasi_jp ? String(pklData.durasi_jp) : '');
    const tempatResmi =
      refSertifikat?.tempat_terbit || rawSekolah.kota || tenantData?.city || docSigners.city || '';
    const rawTanggalTerbit = refSertifikat?.tanggal_terbit;
    const formattedTanggal = rawTanggalTerbit
      ? formatTanggalIndonesia(rawTanggalTerbit)
      : (docSigners.dateStr || formatTanggalIndonesia(new Date()));
    const tanggalResmi =
      settings.overrideTanggalTerbit ||
      (tempatResmi ? `${tempatResmi}, ${formattedTanggal}` : formattedTanggal);
    const kepalaResmi =
      settings.overrideKepalaSekolah ||
      refSertifikat?.penandatangan_nama ||
      rawSekolah.kepala_sekolah ||
      (docSigners.kepsek?.isAssigned ? docSigners.kepsek.personName : '') ||
      '';
    const nipResmi =
      settings.overrideNipKepala ||
      refSertifikat?.penandatangan_nip ||
      rawSekolah.nip_kepala ||
      (docSigners.kepsek?.isAssigned ? docSigners.kepsek.nip : '') ||
      '';
    const picJabatanResmi =
      settings.overrideJabatan ||
      pklData?.penanggung_jawab_jabatan ||
      rawMitra.pic_jabatan ||
      defaultData?.penanggung_jawab_jabatan ||
      'Pimpinan / Pembimbing Lapangan';

    const resolvedMode = (pklData?.assessment_mode || 'DUDI_ONLY') as 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';

    return {
      nomor_sertifikat: nomorResmi,
      durasi_jp: durasiResmi,
      tanggal_terbit: tanggalResmi,
      tanggal_mulai: pklData?.tanggal_mulai || defaultData?.tanggal_mulai || null,
      tanggal_selesai: pklData?.tanggal_selesai || defaultData?.tanggal_selesai || null,
      // Adaptive assessment config
      assessment_mode: resolvedMode,
      weight_dudi: pklData?.weight_dudi ?? 70,
      weight_laporan: pklData?.weight_laporan ?? 15,
      weight_sidang: pklData?.weight_sidang ?? (resolvedMode === 'DUDI_SIDANG' ? 30 : 15),
      weight_soft_skill: (pklData as { weight_soft_skill?: number })?.weight_soft_skill ?? settings?.weightSoftSkill,
      weight_hard_skill: (pklData as { weight_hard_skill?: number })?.weight_hard_skill ?? settings?.weightHardSkill,
      sekolah: {
        nama: rawSekolah.nama || tenantData?.name || pklData?.Tenant?.name || '',
        alamat: rawSekolah.alamat || tenantData?.address || '',
        kota: tempatResmi,
        kode_pos: rawSekolah.kode_pos || tenantData?.kode_pos || '',
        telepon: rawSekolah.telepon || tenantData?.phone || '',
        email: rawSekolah.email || tenantData?.email || '',
        website: rawSekolah.website || tenantData?.website || '',
        kepala_sekolah: kepalaResmi,
        nip_kepala: nipResmi,
        logo_url: rawSekolah.logo_url || tenantData?.logo_url || pklData?.Tenant?.logo_url,
        logo_daerah: rawSekolah.logo_daerah || tenantData?.logo_daerah_url,
        nama_dinas_atas: tenantData?.nama_dinas_atas || rawSekolah.nama_dinas_atas,
        nama_dinas_bawah: tenantData?.nama_dinas_bawah || rawSekolah.nama_dinas_bawah,
        nama_cabang_dinas: tenantData?.nama_cabang_dinas || rawSekolah.nama_cabang_dinas,
        print_header_lines: tenantData?.print_header_lines,
      },
      siswa: {
        nama_siswa: normalizedSiswa.nama || '-',
        nis: normalizedSiswa.nis || '',
        nisn: normalizedSiswa.nisn || '',
        tempat_lahir: normalizedSiswa.tempatLahir || '',
        tanggal_lahir: normalizedSiswa.tanggalLahir || undefined,
        foto: rawSiswa.foto || defaultData?.foto || null,
        program_keahlian: normalizedSiswa.programKeahlian || '',
        konsentrasi_keahlian: normalizedSiswa.jurusanNama || '',
        nama_kelas: normalizedSiswa.namaKelas || '',
      },
      mitra: {
        nama: rawMitra.nama || defaultData?.mitra_nama || '-',
        alamat: pklData?.alamat_dudi || defaultData?.alamat_dudi || rawMitra.alamat || '',
        penanggung_jawab_nama: pklData?.penanggung_jawab_nama || defaultData?.penanggung_jawab_nama || rawMitra.pimpinan_nama || rawMitra.pic_nama || '',
        penanggung_jawab_jabatan: picJabatanResmi,
        instruktur_nama: pklData?.instruktur_nama || defaultData?.instruktur_nama || rawMitra.pic_nama || '',
      },
      pembimbing: {
        nama: pklData?.pembimbing_nama || pklData?.Pembimbing?.nama_guru || null,
        nip: pklData?.pembimbing_nip || pklData?.Pembimbing?.nip || null,
      },
      penilaian: {
        hard_kompetensi_teknis: hardTeknis,
        hard_sop_k3lh: hardK3lh,
        hard_alur_bisnis: hardBisnis,
        soft_kedisiplinan: softDisiplin,
        soft_kerajinan_inisiatif: softInisiatif,
        soft_kerjasama: softKerjasama,
        soft_kejujuran: softJujur,
        soft_tanggung_jawab: softTanggungJawab,
        nilai_akhir_pkl: pklData?.nilai_akhir_pkl ?? defaultData?.nilai_akhir_pkl ?? (avg > 0 ? Math.round(avg * 100) / 100 : null),
        predikat_pkl: pklData?.predikat_pkl || defaultData?.predikat_pkl || null,
        // Composite & DUDI_SIDANG mode scores
        nilai_laporan: pklData?.nilai_laporan ?? null,
        nilai_sidang: pklData?.nilai_sidang ?? null,
        sidang_materi: (pklData as unknown as { sidang_materi?: number | null; nilai_json?: { sidang_materi?: number | null } })?.sidang_materi ?? (pklData as unknown as { nilai_json?: { sidang_materi?: number | null } })?.nilai_json?.sidang_materi ?? (defaultData as unknown as { sidang_materi?: number | null })?.sidang_materi ?? null,
        sidang_komunikasi: (pklData as unknown as { sidang_komunikasi?: number | null; nilai_json?: { sidang_komunikasi?: number | null } })?.sidang_komunikasi ?? (pklData as unknown as { nilai_json?: { sidang_komunikasi?: number | null } })?.nilai_json?.sidang_komunikasi ?? (defaultData as unknown as { sidang_komunikasi?: number | null })?.sidang_komunikasi ?? null,
        sidang_portofolio: (pklData as unknown as { sidang_portofolio?: number | null; nilai_json?: { sidang_portofolio?: number | null } })?.sidang_portofolio ?? (pklData as unknown as { nilai_json?: { sidang_portofolio?: number | null } })?.nilai_json?.sidang_portofolio ?? (defaultData as unknown as { sidang_portofolio?: number | null })?.sidang_portofolio ?? null,
        sidang_sikap: (pklData as unknown as { sidang_sikap?: number | null; nilai_json?: { sidang_sikap?: number | null } })?.sidang_sikap ?? (pklData as unknown as { nilai_json?: { sidang_sikap?: number | null } })?.nilai_json?.sidang_sikap ?? (defaultData as unknown as { sidang_sikap?: number | null })?.sidang_sikap ?? null,
      },
    };
  }, [pklData, defaultData, settings, tenantData, docSigners]);

  // Calculations for Daftar Nilai
  const hardScores = [
    certData.penilaian.hard_kompetensi_teknis ?? 0,
    certData.penilaian.hard_sop_k3lh ?? 0,
    certData.penilaian.hard_alur_bisnis ?? 0,
  ];
  const softScores = [
    certData.penilaian.soft_kedisiplinan ?? 0,
    certData.penilaian.soft_kerajinan_inisiatif ?? 0,
    certData.penilaian.soft_kerjasama ?? 0,
    certData.penilaian.soft_kejujuran ?? 0,
    certData.penilaian.soft_tanggung_jawab ?? 0,
  ];
  const isComposite = certData.assessment_mode === 'COMPOSITE';
  const isDudiSidang = certData.assessment_mode === 'DUDI_SIDANG';
  const hasSchoolEval = isComposite || isDudiSidang;
  const dudiScoresArr = [...hardScores, ...softScores].filter((v) => typeof v === 'number' && !Number.isNaN(v) && v > 0);
  const dudiTotal = dudiScoresArr.reduce((acc, s) => acc + s, 0);
  const dudiAvg = dudiScoresArr.length > 0 ? dudiTotal / dudiScoresArr.length : 0;
  const wDudi = certData.weight_dudi ?? 70;
  const wLaporan = certData.weight_laporan ?? 15;
  const wSidang = certData.weight_sidang ?? (isDudiSidang ? 30 : 15);
  const sidangAspectRows = buildSidangAspectRows(certData.penilaian);
  const hasDetailedSectionC = hasSchoolEval && sidangAspectRows.length > 0;
  const previewCellPad =
    isComposite || hasDetailedSectionC
      ? 'py-[2px] px-1.5 text-[9.5px]'
      : isDudiSidang
      ? 'py-1 px-1.5 text-[10.5px]'
      : 'p-1.5 text-[11px]';
  const portalCellPad =
    isComposite || hasDetailedSectionC
      ? 'py-[0.5mm] px-1.5 text-[7.6pt]'
      : isDudiSidang
      ? 'py-[0.75mm] px-1.5 text-[8.5pt]'
      : 'p-1 text-[9pt]';

  // For display purposes (total row on DUDI_ONLY)
  const totalScore = dudiTotal;

  // Compute displayed nilai akhir depending on mode
  let avgScore: number;
  if (isComposite) {
    const stored = certData.penilaian.nilai_akhir_pkl;
    if (stored !== null && stored !== undefined) {
      avgScore = stored;
    } else {
      const wD = certData.weight_dudi ?? 70;
      const wL = certData.weight_laporan ?? 15;
      const wS = certData.weight_sidang ?? 15;
      let scoreSum = dudiAvg * wD;
      let wSum = wD;
      if (certData.penilaian.nilai_laporan !== null && certData.penilaian.nilai_laporan !== undefined) {
        scoreSum += certData.penilaian.nilai_laporan * wL; wSum += wL;
      }
      if (certData.penilaian.nilai_sidang !== null && certData.penilaian.nilai_sidang !== undefined) {
        scoreSum += certData.penilaian.nilai_sidang * wS; wSum += wS;
      }
      avgScore = wSum > 0 ? scoreSum / wSum : dudiAvg;
    }
  } else if (isDudiSidang) {
    const stored = certData.penilaian.nilai_akhir_pkl;
    if (stored !== null && stored !== undefined) {
      avgScore = stored;
    } else {
      const wD = certData.weight_dudi ?? 70;
      const wS = certData.weight_sidang ?? 30;
      let scoreSum = dudiAvg * wD;
      let wSum = wD;
      if (certData.penilaian.nilai_sidang !== null && certData.penilaian.nilai_sidang !== undefined) {
        scoreSum += certData.penilaian.nilai_sidang * wS; wSum += wS;
      }
      avgScore = wSum > 0 ? scoreSum / wSum : dudiAvg;
    }
  } else {
    avgScore = certData.penilaian.nilai_akhir_pkl ?? dudiAvg;
  }

  const avgScoreFormatted = (Math.round(avgScore * 100) / 100).toFixed(2).replace('.', ',');
  const finalPredikat = certData.penilaian.predikat_pkl ? certData.penilaian.predikat_pkl.toUpperCase() : getPredikatLabel(avgScore);

  const backSigners = useMemo(
    () =>
      resolveActiveBackPklSigners(
        settings.backSigPreset,
        settings.backCustomSigners,
        certData,
        {
          showDudiName: settings.showDudiName,
          showPicName: settings.showPicName,
          overrideJabatan: settings.overrideJabatan,
          kaprogName: orgSigners.kaprogName,
          kaprogNip: orgSigners.kaprogNip,
          wakaHubinName: orgSigners.wakaHubinName,
          wakaHubinNip: orgSigners.wakaHubinNip,
        }
      ),
    [
      settings.backSigPreset,
      settings.backCustomSigners,
      settings.showDudiName,
      settings.showPicName,
      settings.overrideJabatan,
      certData,
      orgSigners,
    ]
  );

  const handlePrint = () => {
    window.print();
  };

  const buildSertifikatDoc = async () => {
    if (isModernOrCustom && modernPreviewRef.current) {
      return exportSertifikatDomToPdf(modernPreviewRef.current);
    }
    const pdfMode = activeTab === 'FRONT' ? 'front_only' : activeTab === 'BACK' ? 'back_only' : 'all';
    const [logoDaerahBase64, logoSekolahBase64] = await Promise.all([
      resolveCoverImageBase64(tenantInfoForKop.logo_daerah_url),
      resolveCoverImageBase64(tenantInfoForKop.logo_url),
    ]);
    const frontSigners = resolveActivePklSigners(
      settings.sigPreset,
      settings.customSigners,
      certData,
      {
        showDudiName: settings.showDudiName,
        showPicName: settings.showPicName,
        overrideJabatan: settings.overrideJabatan,
        kaprogName: orgSigners.kaprogName,
        kaprogNip: orgSigners.kaprogNip,
        wakaHubinName: orgSigners.wakaHubinName,
        wakaHubinNip: orgSigners.wakaHubinNip,
      }
    );
    return generateSertifikatPdf(certData, {
      mode: pdfMode,
      logoDaerahBase64,
      logoSekolahBase64,
      showDudiName,
      showPicName,
      picJabatan: settings.overrideJabatan?.trim() || (isClassicExtended ? undefined : certData.mitra.penanggung_jawab_jabatan),
      frontSigners,
      backSigners,
      templateVariant: isClassicExtended ? 'CLASSIC_EXTENDED' : 'CLASSIC_FORMAL',
      showDefaultKop: settings.showDefaultKop,
      customIntroText: settings.customIntroText,
      customFooterNote: settings.customFooterNote,
      periodeMulai: pklData?.tanggal_mulai || defaultData?.tanggal_mulai,
      periodeSelesai: pklData?.tanggal_selesai || defaultData?.tanggal_selesai,
    });
  };

  const handleDownloadPdf = async () => {
    try {
      setIsDownloadingPdf(true);
      const doc = await buildSertifikatDoc();
      doc.save(`Sertifikat_PKL_${certData.siswa.nama_siswa.replace(/\s+/g, '_')}.pdf`);
      toast.success('File PDF Sertifikat berhasil diunduh!');
    } catch (e) {
      console.error('Download PDF error:', e);
      toast.error('Gagal membuat file PDF sertifikat');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex flex-col justify-between overflow-hidden">
      {/* Top Modal Navigation Bar */}
      <div className="bg-slate-900 border-b border-slate-800 px-6 py-3.5 flex items-center justify-between z-10 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Award size={22} />
          </div>
          <div>
            <h2 className="text-white font-bold text-sm sm:text-base flex items-center gap-2">
              Sertifikat Praktik Kerja Lapangan (PKL)
              <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                {certData.nomor_sertifikat}
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              {certData.siswa.nama_siswa} • NIS: {certData.siswa.nis} • {certData.mitra.nama}
            </p>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="hidden md:flex items-center bg-slate-800/80 p-1 rounded-2xl border border-slate-700/60">
          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'ALL'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 inline mr-1.5" />
            Semua Halaman (2 Hal)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('FRONT')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'FRONT'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 inline mr-1.5" />
            Halaman Depan
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('BACK')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'BACK'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 inline mr-1.5" />
            Halaman Belakang (Nilai)
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Quick Template Switcher */}
          <select
            value={settings.templateVariant}
            onChange={(e) => {
              const nextVariant = e.target.value as SertifikatTemplateVariant;
              handleQuickTemplateChange(nextVariant);
            }}
            aria-label="Pilih Varian Template Sertifikat"
            className="hidden sm:block px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <option value="CLASSIC_FORMAL">Klasik Dinas</option>
            <option value="CLASSIC_EXTENDED">Klasik Lengkap</option>
            <option value="MODERN_NAVY_GOLD">Modern Elegan</option>
            <option value="CUSTOM_BLANKO">Blangko Custom</option>
            <option value="CUSTOM_LAYOUT">Desain Bebas</option>
          </select>

          {/* Tombol Buka Visual Template Editor */}
          <button
            type="button"
            onClick={() => setIsVisualEditorOpen(true)}
            title="Buka Visual Drag & Drop Template Editor (tersimpan ke database)"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border border-violet-500/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25 shadow-sm"
          >
            <LayoutTemplate className="w-3.5 h-3.5 shrink-0 text-violet-300" />
            <span className="hidden sm:inline">Editor Template</span>
          </button>

          {/* Tombol Buka Modal Pengaturan Cetak Lengkap */}
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            title="Buka Pengaturan Cetak Sertifikat PKL Lengkap"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border border-indigo-500/40 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 shadow-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
            <span className="hidden sm:inline">Pengaturan Cetak</span>
            <span className="sm:hidden">Opsi</span>
          </button>

          {/* Toggle Cepat Nama PIC / Poloskan pada TTD */}
          <button
            type="button"
            onClick={() => {
              handleQuickToggle('showPicName');
              toast.info(`Nama PIC / Pimpinan di TTD: ${!settings.showPicName ? 'DISERTAKAN (ON)' : 'DIPOLOSKAN (OFF)'}`);
            }}
            title="Pilih apakah nama PIC/Pimpinan disertakan di atas garis TTD atau dipoloskan (kosong)"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              settings.showPicName
                ? 'bg-blue-500/20 text-blue-300 border-blue-500/40 hover:bg-blue-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white hover:bg-slate-700'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Nama PIC:</span>
            <span className="sm:hidden">PIC:</span>
            <span className={settings.showPicName ? 'text-blue-400 font-extrabold' : 'text-slate-400'}>
              {settings.showPicName ? 'ON' : 'POLOS'}
            </span>
          </button>

          {/* Toggle Cepat Nama DUDI pada TTD */}
          <button
            type="button"
            onClick={() => {
              handleQuickToggle('showDudiName');
              toast.info(`Nama DUDI di TTD: ${!settings.showDudiName ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'}`);
            }}
            title="Aktifkan atau nonaktifkan pencantuman nama DUDI / instansi di bawah teks Penanggung Jawab"
            className={`hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              settings.showDudiName
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>DUDI:</span>
            <span className={settings.showDudiName ? 'text-emerald-400 font-extrabold' : 'text-slate-400'}>
              {settings.showDudiName ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Toggle Cepat Logo Kanan (Logo Sekolah) pada Kop Surat */}
          <button
            type="button"
            onClick={() => {
              handleQuickToggle('showLogoKanan');
              toast.info(`Logo Kanan Sertifikat: ${!settings.showLogoKanan ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'}`);
            }}
            title="Aktifkan atau nonaktifkan Logo Kanan (Logo Sekolah) pada kop surat secara instan"
            className={`hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              settings.showLogoKanan
                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white hover:bg-slate-700'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Logo Kanan:</span>
            <span className={settings.showLogoKanan ? 'text-indigo-400 font-extrabold' : 'text-slate-400'}>
              {settings.showLogoKanan ? 'ON' : 'OFF'}
            </span>
          </button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownloadPdf}
            disabled={isDownloadingPdf}
            className="rounded-xl text-xs font-bold border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            {isDownloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin text-indigo-400" />
            ) : (
              <Download className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
            )}
            Unduh PDF
          </Button>

          <SendDocumentWaButton
            onGenerateWaPdf={async () => {
              const doc = await buildSertifikatDoc();
              return {
                blob: doc.output('blob'),
                fileName: `Sertifikat_PKL_${certData.siswa.nama_siswa.replace(/\s+/g, '_')}.pdf`,
              };
            }}
            defaultFileName={`Sertifikat_PKL_${certData.siswa.nama_siswa.replace(/\s+/g, '_')}.pdf`}
            defaultCaption={`Selamat, terlampir Sertifikat Praktik Kerja Lapangan (PKL) atas nama ${certData.siswa.nama_siswa}.`}
            className="rounded-xl"
          />

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handlePrint}
            className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md"
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" />
            Cetak Dokumen
          </Button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pratinjau Sertifikat"
            className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition-colors ml-1"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Main Preview Workspace (Scrollable) */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-950 flex flex-col items-center gap-8">
        {isLoading && (
          <div className="text-slate-400 text-xs flex items-center gap-2 py-4">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" /> Memuat data sertifikat...
          </div>
        )}

        {isCustomLayout ? (
          <div ref={modernPreviewRef} className="flex flex-col items-center gap-8">
            {(activeTab === 'ALL' || activeTab === 'FRONT') && (
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Halaman 1: Depan ({activeCustomLayout.name})
                </span>
                <div className="shadow-2xl bg-white">
                  <SertifikatCustomSheet
                    page={activeCustomLayout.front}
                    certData={certData}
                    tenantInfo={tenantInfoForKop}
                    settings={settings}
                    orgSigners={orgSigners}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              </div>
            )}

            {(activeTab === 'ALL' || activeTab === 'BACK') && (
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Halaman 2: Belakang (Transkrip Nilai Kustom)
                </span>
                <div className="shadow-2xl bg-white">
                  <SertifikatCustomSheet
                    page={activeCustomLayout.back}
                    certData={certData}
                    tenantInfo={tenantInfoForKop}
                    settings={settings}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              </div>
            )}
          </div>
        ) : isClassicExtended ? (
          <div ref={modernPreviewRef} className="flex flex-col items-center gap-8">
            {(activeTab === 'ALL' || activeTab === 'FRONT') && (
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Halaman 1: Depan (Klasik Lengkap)
                </span>
                <SertifikatPklClassicExtendedFrontSheet
                  certData={certData}
                  settings={settings}
                  tenantInfo={tenantInfoForKop}
                  orgSigners={orgSigners}
                  periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                  periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                />
              </div>
            )}

            {(activeTab === 'ALL' || activeTab === 'BACK') && (
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Halaman 2: Belakang (Daftar Nilai Praktik Kerja Lapangan)
                </span>
                <SertifikatPklClassicExtendedBackSheet
                  certData={certData}
                  settings={settings}
                  tenantInfo={tenantInfoForKop}
                  orgSigners={orgSigners}
                  periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                  periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                />
              </div>
            )}
          </div>
        ) : isModernOrCustom ? (
          <div ref={modernPreviewRef} className="flex flex-col items-center gap-8">
            {(activeTab === 'ALL' || activeTab === 'FRONT') && (
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Halaman 1: Depan ({settings.templateVariant === 'CUSTOM_BLANKO' ? 'Blangko Custom Sekolah' : 'Modern Navy-Gold'})
                </span>
                <SertifikatPklModernFrontSheet
                  certData={certData}
                  settings={settings}
                  tenantInfo={tenantInfoForKop}
                  orgSigners={orgSigners}
                  periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                  periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                />
              </div>
            )}

            {(activeTab === 'ALL' || activeTab === 'BACK') && (
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Halaman 2: Belakang (Daftar Nilai Praktik Kerja Lapangan)
                </span>
                <SertifikatPklModernBackSheet
                  certData={certData}
                  settings={settings}
                  tenantInfo={tenantInfoForKop}
                  orgSigners={orgSigners}
                  periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                  periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                />
              </div>
            )}
          </div>
        ) : (
        <>
        {/* ============================================================ */}
        {/* HALAMAN DEPAN (SERTIFIKAT RESMI LANDSCAPE A4) */}
        {/* ============================================================ */}
        {(activeTab === 'ALL' || activeTab === 'FRONT') && (
          <div className="flex flex-col items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Halaman 1: Depan (Sertifikat Praktik Kerja Lapangan)
            </span>

            <div className="w-[1050px] min-h-[742px] bg-white text-slate-900 p-12 shadow-2xl rounded-none border border-slate-200 flex flex-col justify-between font-serif relative box-border">
              {/* Top Kop Surat Resmi Tenant */}
              <div className="w-full mb-3">
                <PrintHeader variant="landscape" tenantInfo={tenantInfoForKop} />
              </div>

              {/* Title & Number */}
              <div className="text-center my-4 font-serif">
                <h1 className="text-[18px] font-black uppercase tracking-wider underline underline-offset-4 text-slate-950">
                  SERTIFIKAT PRAKTIK KERJA LAPANGAN
                </h1>
                <p className="text-[12px] font-sans text-slate-800 mt-1">
                  Nomor : {certData.nomor_sertifikat}
                </p>
              </div>

              {/* Intro Line */}
              <div className="text-[12px] text-slate-900 font-sans leading-relaxed">
                Kepala {certData.sekolah?.nama || 'Sekolah'} menerangkan bahwa :
              </div>

              {/* Student Biodata Table */}
              <div className="grid grid-cols-[200px_20px_1fr] text-[12px] font-sans gap-y-1.5 pl-6 my-1">
                <div className="text-slate-800">Nama</div>
                <div>:</div>
                <div className="font-bold text-slate-950 uppercase">{certData.siswa.nama_siswa}</div>

                <div className="text-slate-800">Tempat, Tanggal Lahir</div>
                <div>:</div>
                <div>{normalizeStudentIdentity(certData.siswa).ttlFormatted}</div>

                <div className="text-slate-800">Nomor Induk Siswa</div>
                <div>:</div>
                <div className="font-mono">{certData.siswa.nis}</div>

                <div className="text-slate-800">Program Keahlian</div>
                <div>:</div>
                <div>{certData.siswa.program_keahlian}</div>

                <div className="text-slate-800">Konsentrasi Keahlian</div>
                <div>:</div>
                <div>{certData.siswa.konsentrasi_keahlian}</div>
              </div>

              {/* PKL Placement Details */}
              <div className="text-[12px] font-sans leading-relaxed my-1">
                <div>Telah melaksanakan <strong>Praktik Kerja Lapangan di :</strong></div>
                <div className="grid grid-cols-[200px_20px_1fr] gap-y-1 pl-6 mt-1">
                  <div className="text-slate-800">Nama Perusahaan/Instansi</div>
                  <div>:</div>
                  <div className="font-bold uppercase text-slate-950">{certData.mitra.nama}</div>

                  <div className="text-slate-800">Alamat</div>
                  <div>:</div>
                  <div>({certData.mitra.alamat})</div>
                </div>
              </div>

              {/* Clauses */}
              <div className="text-[12px] font-sans leading-relaxed my-2 space-y-1">
                <div>
                  dan telah memenuhi <strong>{certData.durasi_jp} Jam Pelajaran (JP)</strong> dengan hasil <strong>{finalPredikat}</strong>
                </div>
                <div>
                  Sertifikat ini merupakan bagian yang tidak terpisahkan dari IJAZAH siswa yang bersangkutan.
                </div>
              </div>

              {/* Bottom Row: Photo 3x4 & Signature */}
              <div className="flex items-end justify-between pt-6">
                {/* Photo 3x4 Box */}
                <div className="w-[114px] h-[152px] border border-slate-950 flex flex-col items-center justify-center text-slate-600 ml-6 bg-slate-50 font-sans text-xs">
                  {certData.siswa.foto ? (
                    <img src={resolveProfilePhotoUrl(certData.siswa.foto)} alt="Pasfoto Siswa" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <span>foto</span>
                      <span>3x4</span>
                    </>
                  )}
                </div>

                {/* Headmaster Signature Block */}
                <div className="text-center font-sans text-[12px] mr-10 leading-relaxed">
                  <div>{certData.tanggal_terbit}</div>
                  <div className="mt-0.5">Kepala sekolah,</div>
                  <div className="h-20" />
                  <div className="font-bold underline text-slate-950">
                    {certData.sekolah?.kepala_sekolah}
                  </div>
                  {formatNip(certData.sekolah?.nip_kepala) && (
                    <div className="text-[11px] text-slate-700">
                      {formatNip(certData.sekolah?.nip_kepala)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* HALAMAN BELAKANG (DAFTAR NILAI PKL LANDSCAPE A4) */}
        {/* ============================================================ */}
        {(activeTab === 'ALL' || activeTab === 'BACK') && (
          <div className="flex flex-col items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Halaman 2: Belakang (Daftar Nilai Praktik Kerja Lapangan)
            </span>

            <div
              className={`w-[1050px] h-[742px] overflow-hidden bg-white text-slate-900 ${
                hasSchoolEval ? 'p-8' : 'p-11'
              } shadow-2xl rounded-none border border-slate-200 flex flex-col justify-between font-serif relative box-border`}
            >
              <div>
                {/* Header Title */}
                <div className={`text-center ${hasSchoolEval ? 'my-1' : 'my-2'} font-serif`}>
                  <h1 className={`${hasSchoolEval ? 'text-[16px]' : 'text-[18px]'} font-black uppercase tracking-wider text-slate-950`}>
                    DAFTAR NILAI PRAKTIK KERJA LAPANGAN
                  </h1>
                </div>

                {/* Student Short Identity */}
                {hasSchoolEval ? (
                  <div className="grid grid-cols-2 gap-x-6 text-[11px] font-sans my-2">
                    <div className="grid grid-cols-[130px_14px_1fr] gap-y-0.5">
                      <div className="text-slate-800">Nama</div>
                      <div>:</div>
                      <div className="font-bold uppercase text-slate-950 truncate">{certData.siswa.nama_siswa}</div>
                      <div className="text-slate-800">Nomor Induk Siswa</div>
                      <div>:</div>
                      <div className="font-mono truncate">{certData.siswa.nisn || certData.siswa.nis}</div>
                    </div>
                    <div className="grid grid-cols-[145px_14px_1fr] gap-y-0.5">
                      <div className="text-slate-800">Konsentrasi Keahlian</div>
                      <div>:</div>
                      <div className="truncate">{certData.siswa.konsentrasi_keahlian}</div>
                      <div className="text-slate-800">Perusahaan / Instansi</div>
                      <div>:</div>
                      <div className="font-bold uppercase text-slate-950 truncate">{certData.mitra.nama}</div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-[180px_20px_1fr] text-[12px] font-sans gap-y-1.5 my-4">
                    <div className="text-slate-800">Nama</div>
                    <div>:</div>
                    <div className="font-bold uppercase text-slate-950">{certData.siswa.nama_siswa}</div>

                    <div className="text-slate-800">Nomor Induk siswa</div>
                    <div>:</div>
                    <div className="font-mono">{certData.siswa.nisn || certData.siswa.nis}</div>

                    <div className="text-slate-800">Konsentrasi Keahlian</div>
                    <div>:</div>
                    <div>{certData.siswa.konsentrasi_keahlian}</div>

                    <div className="text-slate-800">Nama Perusahaan/Instansi</div>
                    <div>:</div>
                    <div className="font-bold uppercase text-slate-950">{certData.mitra.nama}</div>
                  </div>
                )}

                {/* Formal Assessment Table */}
                <div className={`overflow-hidden border border-slate-950 ${hasSchoolEval ? 'my-1.5' : 'my-2'}`}>
                  <table className={`w-full text-left font-sans border-collapse ${isComposite ? 'text-[10px]' : isDudiSidang ? 'text-[10.5px]' : 'text-[11px]'}`}>
                    <thead>
                      <tr className="border-b border-slate-950 text-center font-bold">
                        <th rowSpan={2} className={`w-12 ${hasSchoolEval ? 'p-1' : 'p-2'} border-r border-slate-950`}>NO.</th>
                        <th rowSpan={2} className={`${hasSchoolEval ? 'p-1' : 'p-2'} border-r border-slate-950 text-center`}>ASPEK PENILAIAN</th>
                        <th colSpan={2} className={`${hasSchoolEval ? 'py-0.5 px-1' : 'p-1'} border-b border-slate-950 text-center`}>NILAI</th>
                      </tr>
                      <tr className="border-b border-slate-950 text-center font-bold">
                        <th className={`w-24 ${hasSchoolEval ? 'py-0.5 px-1' : 'p-1.5'} border-r border-slate-950`}>ANGKA</th>
                        <th className={`w-24 ${hasSchoolEval ? 'py-0.5 px-1' : 'p-1.5'}`}>HURUF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-950">
                      {/* A. HARD SKILL */}
                      <tr className="font-bold bg-slate-50/50">
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>A</td>
                        <td colSpan={3} className={previewCellPad}>HARD SKILL</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>1</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Kompetensi Teknis</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{hardScores[0]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(hardScores[0])}</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>2</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Penerapan SOP dan K3LH</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{hardScores[1]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(hardScores[1])}</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>3</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Memahami Alur Bisnis</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{hardScores[2]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(hardScores[2])}</td>
                      </tr>

                      {/* B. SOFT SKILL */}
                      <tr className="font-bold bg-slate-50/50">
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>B</td>
                        <td colSpan={3} className={previewCellPad}>SOFT SKILL</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>1</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Kedisiplinan</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{softScores[0]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(softScores[0])}</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>2</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Kerajinan, Inisiatif &amp; Kreatifitas</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{softScores[1]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(softScores[1])}</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>3</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Kerjasama (Team Work)</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{softScores[2]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(softScores[2])}</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>4</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Kejujuran</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{softScores[3]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(softScores[3])}</td>
                      </tr>
                      <tr>
                        <td className={`${previewCellPad} text-center border-r border-slate-950`}>5</td>
                        <td className={`${previewCellPad} border-r border-slate-950`}>Tanggung Jawab</td>
                        <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{softScores[4]}</td>
                        <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(softScores[4])}</td>
                      </tr>

                      {/* JUMLAH NILAI – only on DUDI_ONLY */}
                      {!hasSchoolEval && (
                        <tr className="font-bold border-t-2 border-slate-950">
                          <td colSpan={2} className="p-2 text-center border-r border-slate-950">JUMLAH NILAI</td>
                          <td className="p-2 text-center border-r border-slate-950 font-mono font-bold">{totalScore}</td>
                          <td className="p-2 text-center"></td>
                        </tr>
                      )}

                      {/* C. UJIAN / SIDANG PRESENTASI PKL (Mengikuti pola desain A & B) */}
                      {hasSchoolEval && (
                        <>
                          <tr className="font-bold bg-slate-50/50">
                            <td className={`${previewCellPad} text-center border-r border-slate-950`}>C</td>
                            <td colSpan={3} className={`${previewCellPad} uppercase`}>
                              {isComposite
                                ? `EVALUASI SEKOLAH (LAPORAN ${wLaporan}% & SIDANG ${wSidang}%)`
                                : `UJIAN / SIDANG PRESENTASI PKL (BOBOT ${wSidang}%)`}
                            </td>
                          </tr>
                          {isComposite && (
                            <tr>
                              <td className={`${previewCellPad} text-center border-r border-slate-950`}>1</td>
                              <td className={`${previewCellPad} border-r border-slate-950`}>Laporan Praktik Kerja Lapangan (Bobot {wLaporan}%)</td>
                              <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>
                                {certData.penilaian.nilai_laporan !== null && certData.penilaian.nilai_laporan !== undefined ? certData.penilaian.nilai_laporan : '-'}
                              </td>
                              <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(certData.penilaian.nilai_laporan ?? null)}</td>
                            </tr>
                          )}
                          {sidangAspectRows.length > 0 ? (
                            sidangAspectRows.map((row, idx) => (
                              <tr key={`preview-sidang-${row.no}`}>
                                <td className={`${previewCellPad} text-center border-r border-slate-950`}>
                                  {isComposite ? idx + 2 : row.no}
                                </td>
                                <td className={`${previewCellPad} border-r border-slate-950`}>{row.label}</td>
                                <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>{row.value}</td>
                                <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(row.value)}</td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td className={`${previewCellPad} text-center border-r border-slate-950`}>{isComposite ? '2' : '1'}</td>
                              <td className={`${previewCellPad} border-r border-slate-950`}>Ujian / Sidang Presentasi PKL</td>
                              <td className={`${previewCellPad} text-center border-r border-slate-950 font-semibold`}>
                                {certData.penilaian.nilai_sidang !== null && certData.penilaian.nilai_sidang !== undefined ? certData.penilaian.nilai_sidang : '-'}
                              </td>
                              <td className={`${previewCellPad} text-center font-semibold`}>{getPredikatHuruf(certData.penilaian.nilai_sidang ?? null)}</td>
                            </tr>
                          )}
                          <tr className="font-bold bg-slate-50/70">
                            <td colSpan={2} className={`${previewCellPad} text-right border-r border-slate-950`}>
                              Rata-rata Ujian / Sidang Presentasi PKL
                            </td>
                            <td className={`${previewCellPad} text-center border-r border-slate-950`}>
                              {certData.penilaian.nilai_sidang !== null && certData.penilaian.nilai_sidang !== undefined ? certData.penilaian.nilai_sidang : '-'}
                            </td>
                            <td className={`${previewCellPad} text-center`}>{getPredikatHuruf(certData.penilaian.nilai_sidang ?? null)}</td>
                          </tr>
                        </>
                      )}

                      {/* NILAI AKHIR RATA-RATA */}
                      <tr className="font-bold border-t border-slate-950">
                        <td colSpan={2} className={`${hasSchoolEval ? 'py-1 px-1.5' : 'p-2'} text-center border-r border-slate-950`}>NILAI AKHIR RATA-RATA</td>
                        <td className={`${hasSchoolEval ? 'py-1 px-1.5' : 'p-2'} text-center border-r border-slate-950 font-mono font-bold`}>{avgScoreFormatted}</td>
                        <td className={`${hasSchoolEval ? 'py-1 px-1.5' : 'p-2'} text-center font-bold text-slate-950`}>{finalPredikat}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bottom Legend & Back Signatures */}
              {backSigners.length >= 2 ? (
                <div className={`${hasSchoolEval ? 'space-y-1.5 pt-1' : 'space-y-2.5 pt-3'} font-sans text-[10.5px]`}>
                  <div className="border border-slate-950 px-3 py-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[9.5px]">
                    <span className="font-semibold italic">Keterangan Nilai :</span>
                    <span><strong>90–100</strong> A (Amat Baik)</span>
                    <span><strong>80–89</strong> B (Baik)</span>
                    <span><strong>70–79</strong> C (Cukup Baik)</span>
                    <span><strong>60–69</strong> D (Kurang Baik)</span>
                  </div>
                  <PklSignaturesBlock
                    signers={backSigners}
                    tanggalTerbit={certData.tanggal_terbit}
                    variant="classic"
                    dense={hasSchoolEval}
                  />
                </div>
              ) : (
                <div className={`flex items-start justify-between ${hasSchoolEval ? 'pt-2' : 'pt-4'} font-sans text-[11px]`}>
                  {/* Keterangan Nilai Box (Border hitam) */}
                  <div className="border border-slate-950 p-2 w-64 space-y-0.5 shrink-0">
                    <div className="font-semibold mb-0.5 italic">Keterangan Nilai :</div>
                    <div className="grid grid-cols-[60px_20px_1fr] text-[10px] leading-tight">
                      <span>90 - 100</span>
                      <span className="font-bold">A</span>
                      <span className="italic">Amat Baik</span>

                      <span>80 - 89</span>
                      <span className="font-bold">B</span>
                      <span className="italic">Baik</span>

                      <span>70 - 79</span>
                      <span className="font-bold">C</span>
                      <span className="italic">Cukup Baik</span>

                      <span>60 - 69</span>
                      <span className="font-bold">D</span>
                      <span className="italic">Kurang Baik</span>
                    </div>
                  </div>

                  <div className="flex-1 flex justify-end">
                    <PklSignaturesBlock
                      signers={backSigners}
                      tanggalTerbit={certData.tanggal_terbit}
                      variant="classic"
                      dense={hasSchoolEval}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {/* ============================================================ */}
      {/* DIRECT PRINT PORTAL WITH EXACT A4 LANDSCAPE MEDIA RULES */}
      {/* ============================================================ */}
      {createPortal(
        <div id="print-sertifikat-portal" className="hidden">
          {isCustomLayout ? (
            <>
              {(activeTab === 'ALL' || activeTab === 'FRONT') && (
                <div className="sertifikat-print-page">
                  <SertifikatCustomSheet
                    page={activeCustomLayout.front}
                    certData={certData}
                    tenantInfo={tenantInfoForKop}
                    settings={settings}
                    orgSigners={orgSigners}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              )}
              {(activeTab === 'ALL' || activeTab === 'BACK') && (
                <div className="sertifikat-print-page">
                  <SertifikatCustomSheet
                    page={activeCustomLayout.back}
                    certData={certData}
                    tenantInfo={tenantInfoForKop}
                    settings={settings}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              )}
            </>
          ) : isClassicExtended ? (
            <>
              {(activeTab === 'ALL' || activeTab === 'FRONT') && (
                <div className="sertifikat-print-page w-[297mm] h-[210mm] overflow-hidden flex items-center justify-center bg-white">
                  <SertifikatPklClassicExtendedFrontSheet
                    certData={certData}
                    settings={settings}
                    tenantInfo={tenantInfoForKop}
                    orgSigners={orgSigners}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              )}
              {(activeTab === 'ALL' || activeTab === 'BACK') && (
                <div className="sertifikat-print-page w-[297mm] h-[210mm] overflow-hidden flex items-center justify-center bg-white">
                  <SertifikatPklClassicExtendedBackSheet
                    certData={certData}
                    settings={settings}
                    tenantInfo={tenantInfoForKop}
                    orgSigners={orgSigners}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              )}
            </>
          ) : isModernOrCustom ? (
            <>
              {(activeTab === 'ALL' || activeTab === 'FRONT') && (
                <div className="sertifikat-print-page w-[297mm] h-[210mm] overflow-hidden flex items-center justify-center bg-white">
                  <SertifikatPklModernFrontSheet
                    certData={certData}
                    settings={settings}
                    tenantInfo={tenantInfoForKop}
                    orgSigners={orgSigners}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              )}
              {(activeTab === 'ALL' || activeTab === 'BACK') && (
                <div className="sertifikat-print-page w-[297mm] h-[210mm] overflow-hidden flex items-center justify-center bg-white">
                  <SertifikatPklModernBackSheet
                    certData={certData}
                    settings={settings}
                    tenantInfo={tenantInfoForKop}
                    orgSigners={orgSigners}
                    periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
                    periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
                  />
                </div>
              )}
            </>
          ) : (
          <>
          {/* HALAMAN 1 DEPAN */}
          <div className="sertifikat-print-page w-[297mm] h-[210mm] p-[15mm] box-border flex flex-col justify-between font-serif bg-white text-black">
            {/* Kop Surat Resmi Tenant */}
            <div className="w-full mb-2">
              <PrintHeader variant="landscape" tenantInfo={tenantInfoForKop} />
            </div>

            {/* Title & Number */}
            <div className="text-center my-3 font-serif">
              <h1 className="text-[16pt] font-black uppercase underline underline-offset-4">
                SERTIFIKAT PRAKTIK KERJA LAPANGAN
              </h1>
              <p className="text-[10pt] font-sans mt-1">Nomor : {certData.nomor_sertifikat}</p>
            </div>

            <div className="text-[10pt] font-sans">
              Kepala {certData.sekolah?.nama || 'Sekolah'} menerangkan bahwa :
            </div>

            {/* Biodata */}
            <div className="grid grid-cols-[55mm_5mm_1fr] text-[10pt] font-sans gap-y-1 pl-6">
              <div>Nama</div><div>:</div><div className="font-bold uppercase">{certData.siswa.nama_siswa}</div>
              <div>Tempat, Tanggal Lahir</div><div>:</div><div>{normalizeStudentIdentity(certData.siswa).ttlFormatted}</div>
              <div>Nomor Induk Siswa</div><div>:</div><div>{certData.siswa.nis}</div>
              <div>Program Keahlian</div><div>:</div><div>{certData.siswa.program_keahlian}</div>
              <div>Konsentrasi Keahlian</div><div>:</div><div>{certData.siswa.konsentrasi_keahlian}</div>
            </div>

            {/* PKL Info */}
            <div className="text-[10pt] font-sans leading-relaxed">
              <div>Telah melaksanakan <strong>Praktik Kerja Lapangan di :</strong></div>
              <div className="grid grid-cols-[55mm_5mm_1fr] gap-y-1 pl-6 mt-1">
                <div>Nama Perusahaan/Instansi</div><div>:</div><div className="font-bold uppercase">{certData.mitra.nama}</div>
                <div>Alamat</div><div>:</div><div>({certData.mitra.alamat})</div>
              </div>
            </div>

            {/* Clauses */}
            <div className="text-[10pt] font-sans space-y-1">
              <div>
                dan telah memenuhi <strong>{certData.durasi_jp} Jam Pelajaran (JP)</strong> dengan hasil <strong>{finalPredikat}</strong>
              </div>
              <div>
                Sertifikat ini merupakan bagian yang tidak terpisahkan dari IJAZAH siswa yang bersangkutan.
              </div>
            </div>

            {/* Bottom Row */}
            <div className="flex items-end justify-between pt-4">
              <div className="w-[30mm] h-[40mm] border border-black flex flex-col items-center justify-center text-black text-[9pt] font-sans ml-6">
                {certData.siswa.foto ? (
                  <img src={resolveProfilePhotoUrl(certData.siswa.foto)} alt="Pasfoto" className="w-full h-full object-cover" />
                ) : (
                  <><span>foto</span><span>3x4</span></>
                )}
              </div>

              <div className="text-center font-sans text-[10pt] mr-12">
                <div>{certData.tanggal_terbit}</div>
                <div>Kepala sekolah,</div>
                <div className="h-[22mm]" />
                <div className="font-bold underline">{certData.sekolah?.kepala_sekolah}</div>
                {formatNip(certData.sekolah?.nip_kepala) && (
                  <div className="text-[9pt]">{formatNip(certData.sekolah?.nip_kepala)}</div>
                )}
              </div>
            </div>
          </div>

          {/* PAGE BREAK UNTUK HALAMAN 2 */}
          <div className="page-break" style={{ pageBreakAfter: 'always' }} />

          {/* HALAMAN 2 BELAKANG (DAFTAR NILAI) */}
          <div
            className={`sertifikat-print-page w-[297mm] h-[210mm] overflow-hidden ${
              isComposite ? 'p-[7mm_14mm]' : isDudiSidang ? 'p-[8mm_14mm]' : 'p-[10mm_15mm]'
            } box-border flex flex-col justify-between font-serif bg-white text-black`}
          >
            <div>
              <div className="text-center my-0.5 font-serif">
                <h1 className={`${hasSchoolEval ? 'text-[12pt]' : 'text-[14pt]'} font-black uppercase`}>
                  DAFTAR NILAI PRAKTIK KERJA LAPANGAN
                </h1>
              </div>

              {hasSchoolEval ? (
                <div className="grid grid-cols-2 gap-x-6 text-[8.5pt] leading-tight font-sans my-1">
                  <div className="grid grid-cols-[36mm_3mm_1fr] gap-y-0.5">
                    <div>Nama</div><div>:</div><div className="font-bold uppercase truncate">{certData.siswa.nama_siswa}</div>
                    <div>Nomor Induk Siswa</div><div>:</div><div className="truncate">{certData.siswa.nisn || certData.siswa.nis}</div>
                  </div>
                  <div className="grid grid-cols-[40mm_3mm_1fr] gap-y-0.5">
                    <div>Konsentrasi Keahlian</div><div>:</div><div className="truncate">{certData.siswa.konsentrasi_keahlian}</div>
                    <div>Perusahaan / Instansi</div><div>:</div><div className="font-bold uppercase truncate">{certData.mitra.nama}</div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-[50mm_5mm_1fr] text-[9.5pt] font-sans gap-y-0.5 my-2">
                  <div>Nama</div><div>:</div><div className="font-bold uppercase">{certData.siswa.nama_siswa}</div>
                  <div>Nomor Induk siswa</div><div>:</div><div>{certData.siswa.nisn || certData.siswa.nis}</div>
                  <div>Konsentrasi Keahlian</div><div>:</div><div>{certData.siswa.konsentrasi_keahlian}</div>
                  <div>Nama Perusahaan/Instansi</div><div>:</div><div className="font-bold uppercase">{certData.mitra.nama}</div>
                </div>
              )}

              {/* Tabel Penilaian */}
              <div className={`border border-black ${hasSchoolEval ? 'my-1' : 'my-2'}`}>
                <table className={`w-full text-left font-sans border-collapse ${isComposite ? 'text-[8pt]' : isDudiSidang ? 'text-[8.5pt]' : 'text-[9pt]'}`}>
                  <thead>
                    <tr className="border-b border-black text-center font-bold">
                      <th rowSpan={2} className={`w-10 ${portalCellPad} border-r border-black`}>NO.</th>
                      <th rowSpan={2} className={`${portalCellPad} border-r border-black`}>ASPEK PENILAIAN</th>
                      <th colSpan={2} className={`${portalCellPad} border-b border-black`}>NILAI</th>
                    </tr>
                    <tr className="border-b border-black text-center font-bold">
                      <th className={`w-20 ${portalCellPad} border-r border-black`}>ANGKA</th>
                      <th className={`w-20 ${portalCellPad}`}>HURUF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black">
                    <tr className="font-bold"><td className={`${portalCellPad} text-center border-r border-black`}>A</td><td colSpan={3} className={portalCellPad}>HARD SKILL</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>1</td><td className={`${portalCellPad} border-r border-black`}>Kompetensi Teknis</td><td className={`${portalCellPad} text-center border-r border-black`}>{hardScores[0]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(hardScores[0])}</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>2</td><td className={`${portalCellPad} border-r border-black`}>Penerapan SOP dan K3LH</td><td className={`${portalCellPad} text-center border-r border-black`}>{hardScores[1]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(hardScores[1])}</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>3</td><td className={`${portalCellPad} border-r border-black`}>Memahami Alur Bisnis</td><td className={`${portalCellPad} text-center border-r border-black`}>{hardScores[2]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(hardScores[2])}</td></tr>

                    <tr className="font-bold"><td className={`${portalCellPad} text-center border-r border-black`}>B</td><td colSpan={3} className={portalCellPad}>SOFT SKILL</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>1</td><td className={`${portalCellPad} border-r border-black`}>Kedisiplinan</td><td className={`${portalCellPad} text-center border-r border-black`}>{softScores[0]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(softScores[0])}</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>2</td><td className={`${portalCellPad} border-r border-black`}>Kerajinan, Inisiatif &amp; Kreatifitas</td><td className={`${portalCellPad} text-center border-r border-black`}>{softScores[1]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(softScores[1])}</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>3</td><td className={`${portalCellPad} border-r border-black`}>Kerjasama (Team Work)</td><td className={`${portalCellPad} text-center border-r border-black`}>{softScores[2]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(softScores[2])}</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>4</td><td className={`${portalCellPad} border-r border-black`}>Kejujuran</td><td className={`${portalCellPad} text-center border-r border-black`}>{softScores[3]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(softScores[3])}</td></tr>
                    <tr><td className={`${portalCellPad} text-center border-r border-black`}>5</td><td className={`${portalCellPad} border-r border-black`}>Tanggung Jawab</td><td className={`${portalCellPad} text-center border-r border-black`}>{softScores[4]}</td><td className={`${portalCellPad} text-center`}>{getPredikatHuruf(softScores[4])}</td></tr>

                    {/* JUMLAH NILAI – only on DUDI_ONLY */}
                    {!hasSchoolEval && (
                      <tr className="font-bold border-t-2 border-black">
                        <td colSpan={2} className="p-1.5 text-center border-r border-black">JUMLAH NILAI</td>
                        <td className="p-1.5 text-center border-r border-black">{totalScore}</td>
                        <td></td>
                      </tr>
                    )}

                    {/* C. UJIAN / SIDANG PRESENTASI PKL (Mengikuti pola desain A & B) */}
                    {hasSchoolEval && (
                      <>
                        <tr className="font-bold">
                          <td className={`${portalCellPad} text-center border-r border-black`}>C</td>
                          <td colSpan={3} className={`${portalCellPad} uppercase`}>
                            {isComposite
                              ? `EVALUASI SEKOLAH (LAPORAN ${wLaporan}% & SIDANG ${wSidang}%)`
                              : `UJIAN / SIDANG PRESENTASI PKL (BOBOT ${wSidang}%)`}
                          </td>
                        </tr>
                        {isComposite && (
                          <tr>
                            <td className={`${portalCellPad} text-center border-r border-black`}>1</td>
                            <td className={`${portalCellPad} border-r border-black`}>Laporan Praktik Kerja Lapangan (Bobot {wLaporan}%)</td>
                            <td className={`${portalCellPad} text-center border-r border-black`}>
                              {certData.penilaian.nilai_laporan !== null && certData.penilaian.nilai_laporan !== undefined ? certData.penilaian.nilai_laporan : '-'}
                            </td>
                            <td className={`${portalCellPad} text-center`}>{getPredikatHuruf(certData.penilaian.nilai_laporan ?? null)}</td>
                          </tr>
                        )}
                        {sidangAspectRows.length > 0 ? (
                          sidangAspectRows.map((row, idx) => (
                            <tr key={`portal-sidang-${row.no}`}>
                              <td className={`${portalCellPad} text-center border-r border-black`}>
                                {isComposite ? idx + 2 : row.no}
                              </td>
                              <td className={`${portalCellPad} border-r border-black`}>{row.label}</td>
                              <td className={`${portalCellPad} text-center border-r border-black`}>{row.value}</td>
                              <td className={`${portalCellPad} text-center`}>{getPredikatHuruf(row.value)}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td className={`${portalCellPad} text-center border-r border-black`}>{isComposite ? '2' : '1'}</td>
                            <td className={`${portalCellPad} border-r border-black`}>Ujian / Sidang Presentasi PKL</td>
                            <td className={`${portalCellPad} text-center border-r border-black`}>
                              {certData.penilaian.nilai_sidang !== null && certData.penilaian.nilai_sidang !== undefined ? certData.penilaian.nilai_sidang : '-'}
                            </td>
                            <td className={`${portalCellPad} text-center`}>{getPredikatHuruf(certData.penilaian.nilai_sidang ?? null)}</td>
                          </tr>
                        )}
                        <tr className="font-bold">
                          <td colSpan={2} className={`${portalCellPad} text-right border-r border-black`}>
                            Rata-rata Ujian / Sidang Presentasi PKL
                          </td>
                          <td className={`${portalCellPad} text-center border-r border-black`}>
                            {certData.penilaian.nilai_sidang !== null && certData.penilaian.nilai_sidang !== undefined ? certData.penilaian.nilai_sidang : '-'}
                          </td>
                          <td className={`${portalCellPad} text-center`}>{getPredikatHuruf(certData.penilaian.nilai_sidang ?? null)}</td>
                        </tr>
                      </>
                    )}

                    <tr className="font-bold border-t border-black">
                      <td colSpan={2} className={`${portalCellPad} text-center border-r border-black`}>NILAI AKHIR RATA-RATA</td>
                      <td className={`${portalCellPad} text-center border-r border-black`}>{avgScoreFormatted}</td>
                      <td className={`${portalCellPad} text-center`}>{finalPredikat}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {backSigners.length >= 2 ? (
              <div className={`${hasSchoolEval ? 'space-y-1 pt-1' : 'space-y-2 pt-2'} font-sans text-[8pt]`}>
                <div className="border border-black px-2 py-0.5 flex flex-wrap items-center gap-x-3 text-[7.5pt]">
                  <span className="font-semibold italic">Keterangan Nilai :</span>
                  <span><strong>90-100</strong> A (Amat Baik)</span>
                  <span><strong>80-89</strong> B (Baik)</span>
                  <span><strong>70-79</strong> C (Cukup Baik)</span>
                  <span><strong>60-69</strong> D (Kurang Baik)</span>
                </div>
                <PklSignaturesBlock
                  signers={backSigners}
                  tanggalTerbit={certData.tanggal_terbit}
                  variant="classic"
                  dense={hasSchoolEval}
                />
              </div>
            ) : (
              <div className={`flex items-start justify-between ${hasSchoolEval ? 'pt-1' : 'pt-2'} font-sans text-[8.5pt]`}>
                <div className="border border-black p-1.5 w-56 shrink-0">
                  <div className="font-semibold italic mb-0.5">Keterangan Nilai :</div>
                  <div className="grid grid-cols-[45px_15px_1fr] text-[7.5pt] leading-tight">
                    <span>90 - 100</span><span className="font-bold">A</span><span>Amat Baik</span>
                    <span>80 - 89</span><span className="font-bold">B</span><span>Baik</span>
                    <span>70 - 79</span><span className="font-bold">C</span><span>Cukup Baik</span>
                    <span>60 - 69</span><span className="font-bold">D</span><span>Kurang Baik</span>
                  </div>
                </div>

                <div className="flex-1 flex justify-end">
                  <PklSignaturesBlock
                    signers={backSigners}
                    tanggalTerbit={certData.tanggal_terbit}
                    variant="classic"
                    dense={hasSchoolEval}
                  />
                </div>
              </div>
            )}
          </div>
          </>
          )}
        </div>,
        document.body
      )}

      {/* Global CSS for Clean Landscape Printing */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 0;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #root {
            display: none !important;
          }
          body > :not(#print-sertifikat-portal) {
            display: none !important;
          }
          body {
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          #print-sertifikat-portal {
            display: block !important;
          }
          .sertifikat-print-page {
            page-break-after: always;
            break-after: page;
          }
          .sertifikat-print-page:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
      `}</style>

      {/* Modal Pengaturan Cetak Sertifikat Lengkap */}
      <PengaturanCetakSertifikatModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        currentSettings={settings}
        onSave={updateSettings}
        onOpenVisualEditor={() => setIsVisualEditorOpen(true)}
        tahunPelajaranId={pklData?.tahun_pelajaran_id || defaultData?.tahun_pelajaran_id || undefined}
        defaultData={{
          namaSekolah: certData.sekolah?.nama,
          kepalaSekolah: certData.sekolah?.kepala_sekolah,
          nipKepala: certData.sekolah?.nip_kepala,
          tanggalTerbit: certData.tanggal_terbit,
          durasiJp: String(certData.durasi_jp),
          mitraNama: certData.mitra?.nama,
          picJabatan: certData.mitra?.penanggung_jawab_jabatan,
        }}
      />

      {/* Visual Drag & Drop Template Editor */}
      {isVisualEditorOpen && (
        <SertifikatTemplateEditorModal
          isOpen={isVisualEditorOpen}
          onClose={() => setIsVisualEditorOpen(false)}
          currentSettings={settings}
          onSaved={(updated) => updateSettings(updated)}
          previewCertData={certData}
          tenantInfo={tenantInfoForKop}
          periodeMulai={pklData?.tanggal_mulai || defaultData?.tanggal_mulai}
          periodeSelesai={pklData?.tanggal_selesai || defaultData?.tanggal_selesai}
        />
      )}
    </div>
  );
});
