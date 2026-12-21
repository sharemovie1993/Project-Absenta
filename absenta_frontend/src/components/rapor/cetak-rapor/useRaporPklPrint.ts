import { useState, useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { hubinApi } from '../../../api/hubin.api';
import { raporApi } from '../../../api/rapor.api';
import { sekolahApi } from '../../../api/academic/sekolah.api';
import { getMyTenant } from '../../../api/tenants.api';
import { generateRaporPklSinglePdf, generateRaporPklBatchPdf, RaporPklItemData } from '../../../utils/print/modules/pdfRaporPkl';
import {
  generateSertifikatSinglePdf,
  generateSertifikatBatchPdf,
  SertifikatPklPrintData,
  formatTanggalIndonesia,
} from '../../../utils/print/modules/pdfSertifikatPkl';
import { resolveCoverImageBase64 } from '../../../utils/print/rapor/raporShared';
import { getStoredSertifikatSettings } from '../../hubin/PengaturanCetakSertifikatModal';
import { resolveActivePklSigners, resolveActiveBackPklSigners } from '../../hubin/PklSignaturesBlock';
import { LegerStudent, AcademicYear, Semester } from '../../../types/cetakRapor.types';
import { User, useAuthStore } from '../../../store/authStore';
import { useRaporRenderStore } from '../../../store/raporRenderStore';
import { useWaliKelasOptions } from '../../../hooks/useWaliKelasOptions';
import { useDocumentSigners } from '../../../hooks/useDocumentSigners';

export interface KelasOptionItem {
  id: string;
  nama_kelas?: string;
  nama?: string;
  nama_lengkap?: string;
  tingkat?: number | string;
  jurusan_id?: string;
  kode_jurusan?: string;
  jurusan?: {
    id?: string;
    kode_jurusan?: string;
  };
}

export interface SiswaPlacementData {
  id?: string;
  nama_siswa?: string;
  nis?: string;
  nisn?: string;
  tempat_lahir?: string;
  tanggal_lahir?: string | Date;
  foto?: string | null;
  Kelas?: {
    nama_kelas?: string;
  };
  Jurusan?: {
    nama?: string;
    ProgramKeahlian?: {
      nama?: string;
    };
  };
}

export interface MitraPlacementData {
  nama?: string;
  alamat?: string;
  pic_nama?: string;
  pic_jabatan?: string;
  deskripsi_tp?: string;
  SettingDeskripsiPkl?: Array<{ deskripsi_tp?: string }>;
}

export interface PembimbingPlacementData {
  nama_guru?: string;
  nama?: string;
  nip?: string;
}

export interface PlacementRecord {
  id?: string;
  siswa_id?: string;
  Siswa?: SiswaPlacementData;
  Mitra?: MitraPlacementData;
  Pembimbing?: PembimbingPlacementData;
  mitra_nama?: string;
  alamat_dudi?: string;
  nomor_sertifikat?: string;
  tanggal_mulai?: string | Date;
  tanggal_selesai?: string | Date;
  instruktur_nama?: string;
  penanggung_jawab_nama?: string;
  penanggung_jawab_jabatan?: string;
  catatan_pkl?: string;
  deskripsi_tp?: string;
  status?: string;
  sakit_pkl?: number;
  izin_pkl?: number;
  alpa_pkl?: number;
  auto_sakit?: number;
  auto_izin?: number;
  auto_alpa?: number;
  hard_kompetensi_teknis?: number | null;
  hard_sop_k3lh?: number | null;
  hard_alur_bisnis?: number | null;
  soft_kedisiplinan?: number | null;
  soft_kerajinan_inisiatif?: number | null;
  soft_kerjasama?: number | null;
  soft_kejujuran?: number | null;
  soft_tanggung_jawab?: number | null;
  nilai_akhir_pkl?: number | null;
  predikat_pkl?: string | null;
}

interface HubinPlacementResponse {
  list?: PlacementRecord[];
  data?: PlacementRecord[] | { list?: PlacementRecord[] };
}

interface ExtendedUserContext {
  nama?: string;
  name?: string;
  full_name?: string;
  nip?: string;
}

export interface UseRaporPklPrintProps {
  selectedKelas: string;
  classList: KelasOptionItem[];
  activeYear: AcademicYear | null;
  activeSemester: Semester | null;
  user: User | null;
  setPdfLoading: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  waliKelasNama?: string;
  waliKelasNip?: string;
  students?: LegerStudent[];
}

/**
 * Helper to build SertifikatPklPrintData accurately matching Hubin backend schema
 */
function buildCertPrintData(
  placement: PlacementRecord,
  certDetail: any,
  sekolah: any,
  tenantInfo: any,
  currentKelasObj: KelasOptionItem | undefined,
  activeYear: AcademicYear | null,
  activeSemester: Semester | null
): SertifikatPklPrintData {
  const rawSiswa = certDetail?.Siswa || placement.Siswa || {};
  const rawMitra = certDetail?.Mitra || placement.Mitra || {};
  const rawSekolah = certDetail?.sekolah || sekolah || {};

  const hardTeknis = certDetail?.hard_kompetensi_teknis ?? placement.hard_kompetensi_teknis ?? 0;
  const hardK3lh = certDetail?.hard_sop_k3lh ?? placement.hard_sop_k3lh ?? 0;
  const hardBisnis = certDetail?.hard_alur_bisnis ?? placement.hard_alur_bisnis ?? 0;

  const softDisiplin = certDetail?.soft_kedisiplinan ?? placement.soft_kedisiplinan ?? 0;
  const softInisiatif = certDetail?.soft_kerajinan_inisiatif ?? placement.soft_kerajinan_inisiatif ?? 0;
  const softKerjasama = certDetail?.soft_kerjasama ?? placement.soft_kerjasama ?? 0;
  const softJujur = certDetail?.soft_kejujuran ?? placement.soft_kejujuran ?? 0;
  const softTanggungJawab = certDetail?.soft_tanggung_jawab ?? placement.soft_tanggung_jawab ?? 0;

  const validScores = [hardTeknis, hardK3lh, hardBisnis, softDisiplin, softInisiatif, softKerjasama, softJujur, softTanggungJawab].filter(
    (v) => typeof v === 'number' && !Number.isNaN(v) && v > 0
  );
  const avg = validScores.length > 0 ? validScores.reduce((a, b) => a + b, 0) / validScores.length : 0;

  const printSettings = getStoredSertifikatSettings();
  const refSertifikat = certDetail?.referensi_sertifikat;
  const nomorResmi = certDetail?.nomor_sertifikat || refSertifikat?.nomor_surat || placement.nomor_sertifikat || '-';
  const durasiResmi = printSettings.overrideDurasiJp || String(refSertifikat?.durasi_jp || '792');
  const tempatResmi = refSertifikat?.tempat_terbit || rawSekolah.kota || sekolah?.kota || tenantInfo?.city || 'Purwakarta';
  const rawTanggalTerbit = refSertifikat?.tanggal_terbit;
  const formattedTanggal = rawTanggalTerbit ? formatTanggalIndonesia(rawTanggalTerbit) : formatTanggalIndonesia(new Date());
  const tanggalResmi = printSettings.overrideTanggalTerbit || `${tempatResmi}, ${formattedTanggal}`;
  const kepalaResmi = printSettings.overrideKepalaSekolah || refSertifikat?.penandatangan_nama || rawSekolah.kepala_sekolah || sekolah?.kepala_sekolah || tenantInfo?.kepala_sekolah || '';
  const nipResmi = printSettings.overrideNipKepala || refSertifikat?.penandatangan_nip || rawSekolah.nip_kepala || sekolah?.nip_kepala || tenantInfo?.nip_kepala || '';
  const picJabatanResmi = printSettings.overrideJabatan || certDetail?.penanggung_jawab_jabatan || rawMitra.pic_jabatan || placement.penanggung_jawab_jabatan || 'Pimpinan / Pembimbing Lapangan';

  return {
    nomor_sertifikat: nomorResmi,
    durasi_jp: durasiResmi,
    tanggal_terbit: tanggalResmi,
    assessment_mode: (certDetail?.assessment_mode || 'DUDI_ONLY') as 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE',
    weight_dudi: certDetail?.weight_dudi ?? 70,
    weight_laporan: certDetail?.weight_laporan ?? 15,
    weight_sidang: certDetail?.weight_sidang ?? 15,
    weight_soft_skill: certDetail?.weight_soft_skill,
    weight_hard_skill: certDetail?.weight_hard_skill,
    sekolah: {
      nama: rawSekolah.nama || sekolah?.nama || tenantInfo?.name || 'SMK NEGERI 1 PLERED',
      alamat: rawSekolah.alamat || sekolah?.alamat || tenantInfo?.address || '',
      kota: tempatResmi,
      kode_pos: rawSekolah.kode_pos || sekolah?.kode_pos || tenantInfo?.kode_pos || '',
      telepon: rawSekolah.telepon || sekolah?.telepon || tenantInfo?.phone || '',
      email: rawSekolah.email || sekolah?.email || tenantInfo?.email || '',
      website: rawSekolah.website || sekolah?.website || tenantInfo?.website || '',
      kepala_sekolah: kepalaResmi,
      nip_kepala: nipResmi,
      logo_url: tenantInfo?.logo_url || rawSekolah.logo_url || sekolah?.logo_url || undefined,
      logo_daerah: tenantInfo?.logo_daerah_url || rawSekolah.logo_daerah || sekolah?.logo_daerah || undefined,
      nama_dinas_atas: tenantInfo?.nama_dinas_atas || rawSekolah.nama_dinas_atas || undefined,
      nama_dinas_bawah: tenantInfo?.nama_dinas_bawah || rawSekolah.nama_dinas_bawah || undefined,
      nama_cabang_dinas: tenantInfo?.nama_cabang_dinas || rawSekolah.nama_cabang_dinas || undefined,
      print_header_lines: tenantInfo?.print_header_lines || rawSekolah.print_header_lines || undefined,
    },
    siswa: {
      nama_siswa: rawSiswa.nama_siswa || 'Siswa',
      nis: rawSiswa.nis || placement.Siswa?.nis || '-',
      nisn: rawSiswa.nisn || placement.Siswa?.nisn || '-',
      tempat_lahir: rawSiswa.tempat_lahir || '',
      tanggal_lahir: rawSiswa.tanggal_lahir || null,
      foto: rawSiswa.foto || null,
      program_keahlian:
        rawSiswa.Kelas?.Jurusan?.ProgramKeahlian?.nama ||
        rawSiswa.Jurusan?.ProgramKeahlian?.nama ||
        placement.Siswa?.Kelas?.Jurusan?.ProgramKeahlian?.nama ||
        placement.Siswa?.Jurusan?.ProgramKeahlian?.nama ||
        (placement as any)?.program_keahlian ||
        '-',
      konsentrasi_keahlian:
        rawSiswa.Kelas?.Jurusan?.nama ||
        rawSiswa.Jurusan?.nama ||
        placement.Siswa?.Kelas?.Jurusan?.nama ||
        placement.Siswa?.Jurusan?.nama ||
        '-',
      nama_kelas: currentKelasObj?.nama_kelas || rawSiswa.Kelas?.nama_kelas || '',
    },
    mitra: {
      nama: rawMitra.nama || placement.Mitra?.nama || placement.mitra_nama || 'DUDI MITRA',
      alamat: certDetail?.alamat_dudi || rawMitra.alamat || placement.alamat_dudi || placement.Mitra?.alamat || '',
      penanggung_jawab_nama: certDetail?.penanggung_jawab_nama || placement.penanggung_jawab_nama || rawMitra.pimpinan_nama || rawMitra.pic_nama || placement.Mitra?.pic_nama || '',
      penanggung_jawab_jabatan: picJabatanResmi,
      instruktur_nama: certDetail?.instruktur_nama || placement.instruktur_nama || rawMitra.pic_nama || placement.Mitra?.pic_nama || '',
    },
    pembimbing: {
      nama: certDetail?.pembimbing_nama || placement.Pembimbing?.nama_guru || null,
      nip: certDetail?.pembimbing_nip || placement.Pembimbing?.nip || null,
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
      nilai_akhir_pkl: certDetail?.nilai_akhir_pkl ?? placement.nilai_akhir_pkl ?? (validScores.length > 0 ? Math.round(avg * 100) / 100 : null),
      predikat_pkl: certDetail?.predikat_pkl || placement.predikat_pkl || '-',
      nilai_laporan: certDetail?.nilai_laporan ?? null,
      nilai_sidang: certDetail?.nilai_sidang ?? null,
    },
  };
}

export function useRaporPklPrint({
  selectedKelas,
  classList,
  activeYear,
  activeSemester,
  user,
  setPdfLoading,
  waliKelasNama: propWaliKelasNama,
  waliKelasNip: propWaliKelasNip,
  students = [],
}: UseRaporPklPrintProps) {
  const { rawList: allWaliKelas } = useWaliKelasOptions({ onlyActive: true, tahunPelajaranId: activeYear?.id });
  const selectedKelasObj = useMemo(
    () => classList.find((c) => c.id === selectedKelas),
    [classList, selectedKelas]
  );
  const selectedJurusanId = selectedKelasObj?.jurusan_id || selectedKelasObj?.jurusan?.id;
  const docSigners = useDocumentSigners({
    tahunPelajaranId: activeYear?.id,
    jurusanId: selectedJurusanId,
  });
  const orgSigners = useMemo(
    () => ({
      kaprogName: docSigners.kaprog?.isAssigned ? docSigners.kaprog.personName : undefined,
      kaprogNip: docSigners.kaprog?.isAssigned ? docSigners.kaprog.nip : undefined,
      wakaHubinName: docSigners.wakaHubin?.isAssigned ? docSigners.wakaHubin.personName : undefined,
      wakaHubinNip: docSigners.wakaHubin?.isAssigned ? docSigners.wakaHubin.nip : undefined,
    }),
    [docSigners]
  );
  const [isBatchPklPrinting, setIsBatchPklPrinting] = useState(false);
  const [isBatchSertifikatPrinting, setIsBatchSertifikatPrinting] = useState(false);
  const [showLogoKananSertifikat, setShowLogoKananSertifikat] = useState<boolean>(() => {
    try {
      return localStorage.getItem('absenta_sertifikat_logo_kanan') === 'true';
    } catch {
      return false;
    }
  });

  const toggleShowLogoKananSertifikat = useCallback(() => {
    setShowLogoKananSertifikat((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('absenta_sertifikat_logo_kanan', String(next));
      } catch {}
      toast.info(`Logo Kanan Sertifikat PKL: ${next ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'}`);
      return next;
    });
  }, []);

  const resolveWaliKelas = useCallback(
    (targetKelasId?: string) => {
      const kId = targetKelasId || selectedKelas;
      if (propWaliKelasNama && propWaliKelasNama.trim() !== '' && propWaliKelasNama !== 'Wali Kelas') {
        return {
          nama: propWaliKelasNama,
          nip: propWaliKelasNip || '-',
        };
      }
      const matched = allWaliKelas?.find((w) => w.kelas_id === kId);
      if (matched) {
        const nama =
          matched.Guru?.nama_guru ||
          (matched as any)?.User?.Guru?.nama_guru ||
          (matched as any)?.User?.full_name;
        const nip =
          matched.Guru?.nip ||
          (matched as any)?.User?.Guru?.nip ||
          '-';
        if (nama && nama.trim() !== '') {
          return { nama, nip };
        }
      }
      // Zero fallback: jika belum ada SK di tahun pelajaran ini, kosongkan
      return {
        nama: '',
        nip: '',
      };
    },
    [selectedKelas, propWaliKelasNama, propWaliKelasNip, allWaliKelas]
  );

  // ── 1. Cetak Rapor PKL Single (2 Halaman) ──
  const handlePrintRaporPkl = useCallback(
    async (student: LegerStudent) => {
      const key = `pkl_${student.id}`;
      const { startRender, updateProgress, finishRender, failRender } = useRaporRenderStore.getState();
      setPdfLoading((prev) => ({ ...prev, [key]: true }));
      startRender(`Rapor PKL - ${student.nama_siswa}`, 1, `Mengambil data penempatan PKL ${student.nama_siswa}...`);
      updateProgress({ stage: 'fetching', progressPercent: 25 });
      try {
        const res = (await hubinApi.getPenempatan({
          search: student.nis || student.nama_siswa,
          kelas_id: selectedKelas,
          tahun_pelajaran_id: activeYear?.id,
          limit: 20,
        })) as unknown as HubinPlacementResponse;

        const rawList = res?.list || (Array.isArray(res?.data) ? res.data : (res?.data as { list?: PlacementRecord[] })?.list) || [];
        const placementList: PlacementRecord[] = Array.isArray(rawList) ? rawList : [];

        // Prioritaskan record penempatan yang sudah memiliki nilai dan paling mutakhir
        const matchingPlacements = placementList.filter(
          (p: PlacementRecord) =>
            p.siswa_id === student.id ||
            p.Siswa?.id === student.id ||
            p.Siswa?.nis === student.nis
        );
        const placement = matchingPlacements.sort((a, b) => {
          const aHasScore = (a as any).nilai_akhir_pkl != null ? 1 : 0;
          const bHasScore = (b as any).nilai_akhir_pkl != null ? 1 : 0;
          if (bHasScore !== aHasScore) return bHasScore - aHasScore;
          return new Date((b as any).updated_at || 0).getTime() - new Date((a as any).updated_at || 0).getTime();
        })[0];

        if (!placement) {
          const warningMsg = `Siswa ${student.nama_siswa} belum memiliki data penempatan PKL di modul Hubin.`;
          failRender(warningMsg);
          toast.warning(warningMsg);
          return;
        }

        updateProgress({
          stage: 'processing',
          stageText: 'Menyusun nilai pembimbing, instruktur DUDI & kompetensi...',
          progressPercent: 60,
        });

        const [sekolahRes, tenantRes, raporSettingsRes] = await Promise.allSettled([
          sekolahApi.getProfile(),
          getMyTenant().catch(() => null),
          raporApi.getRaporSettings({
            tahun_pelajaran_id: activeYear?.id,
            semester_id: activeSemester?.id,
          }).catch(() => null),
        ]);
        const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
        const tenantInfo = tenantRes.status === 'fulfilled' ? tenantRes.value : null;
        const raporSettings = raporSettingsRes.status === 'fulfilled' ? (raporSettingsRes.value?.data || raporSettingsRes.value) : null;
        const currentKelasObj = (classList ?? []).find((k) => k.id === selectedKelas);
        const extUser = user as unknown as ExtendedUserContext | null;
        const walasInfo = resolveWaliKelas(selectedKelas || (placement.Siswa as any)?.kelas_id);

        const isGenap = Boolean(
          (activeSemester?.nama || activeSemester?.nama_semester || '').toLowerCase().includes('genap') ||
          (activeSemester?.nama || '').toLowerCase().includes('2')
        );

        let effectiveDateVal = isGenap ? raporSettings?.tanggal_rapor_genap : raporSettings?.tanggal_rapor_ganjil;
        if (!effectiveDateVal) effectiveDateVal = raporSettings?.tanggal_rapor;
        if (!effectiveDateVal && (placement as any)?.referensi_sertifikat?.tanggal_terbit) {
          effectiveDateVal = (placement as any).referensi_sertifikat.tanggal_terbit;
        }

        let formattedTanggalTerbit = formatTanggalIndonesia(new Date());
        if (effectiveDateVal) {
          const parts = String(effectiveDateVal).split('-');
          if (parts.length === 3) {
            const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
            formattedTanggalTerbit = `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1]} ${parts[0]}`;
          } else {
            formattedTanggalTerbit = formatTanggalIndonesia(effectiveDateVal);
          }
        }

        const resolvedKota = raporSettings?.tempat_terbit || sekolah?.kota || tenantInfo?.city || 'Purwakarta';
        const resolvedKepsekNama = raporSettings?.kepsek_nama || sekolah?.kepala_sekolah || tenantInfo?.kepala_sekolah || '';
        const resolvedKepsekNip = raporSettings?.kepsek_nip || sekolah?.nip_kepala || tenantInfo?.nip_kepala || '';

        const raporItem: RaporPklItemData = {
          siswa: {
            id: student.id,
            nama_siswa: student.nama_siswa,
            nis: student.nis || placement.Siswa?.nis || '-',
            nisn: placement.Siswa?.nisn || '-',
            nama_kelas: currentKelasObj?.nama_kelas || currentKelasObj?.nama || placement.Siswa?.Kelas?.nama_kelas || '',
            program_keahlian:
              placement.Siswa?.Kelas?.Jurusan?.ProgramKeahlian?.nama ||
              placement.Siswa?.Jurusan?.ProgramKeahlian?.nama ||
              (placement as any)?.program_keahlian ||
              currentKelasObj?.nama_kelas ||
              '-',
            konsentrasi_keahlian:
              placement.Siswa?.Kelas?.Jurusan?.nama ||
              placement.Siswa?.Jurusan?.nama ||
              (placement as any)?.konsentrasi_keahlian ||
              currentKelasObj?.nama_kelas ||
              '',
          },
          pkl: {
            mitra_nama: placement.Mitra?.nama || placement.mitra_nama || 'DUDI MITRA',
            mitra_alamat: placement.alamat_dudi || placement.Mitra?.alamat || '',
            tanggal_mulai: placement.tanggal_mulai,
            tanggal_selesai: placement.tanggal_selesai,
            instruktur_nama: placement.instruktur_nama || placement.Mitra?.pic_nama || placement.penanggung_jawab_nama || '',
            pembimbing_nama: placement.Pembimbing?.nama_guru || placement.Pembimbing?.nama || '',
            pembimbing_nip: placement.Pembimbing?.nip || '',
            catatan_pkl: placement.catatan_pkl || '',
            deskripsi_tp: placement.deskripsi_tp || '',
            sakit_pkl: placement.sakit_pkl ?? (placement.auto_sakit ?? (student.sakit ?? 0)),
            izin_pkl: placement.izin_pkl ?? (placement.auto_izin ?? (student.izin ?? 0)),
            alpa_pkl: placement.alpa_pkl ?? (placement.auto_alpa ?? (student.alpa ?? 0)),
          },
          penilaian: {
            hard_kompetensi_teknis: placement.hard_kompetensi_teknis ?? null,
            hard_sop_k3lh: placement.hard_sop_k3lh ?? null,
            hard_alur_bisnis: placement.hard_alur_bisnis ?? null,
            soft_kedisiplinan: placement.soft_kedisiplinan ?? null,
            soft_kerajinan_inisiatif: placement.soft_kerajinan_inisiatif ?? null,
            soft_kerjasama: placement.soft_kerjasama ?? null,
            soft_kejujuran: placement.soft_kejujuran ?? null,
            soft_tanggung_jawab: placement.soft_tanggung_jawab ?? null,
            nilai_akhir_pkl: placement.nilai_akhir_pkl ?? null,
            predikat_pkl: placement.predikat_pkl || null,
          },
          sekolah: {
            nama: sekolah?.nama || tenantInfo?.name || 'SMK NEGERI 1 PLERED',
            kota: resolvedKota,
            kepala_sekolah: resolvedKepsekNama,
            nip_kepala: resolvedKepsekNip,
          },
          wali_kelas: {
            nama: walasInfo.nama,
            nip: walasInfo.nip,
          },
          tahun_pelajaran: activeYear?.nama || '',
          semester: activeSemester?.nama || '',
          tanggal_terbit: formattedTanggalTerbit,
        };

        updateProgress({
          stage: 'rendering',
          stageText: 'Merender tata letak 2 halaman Rapor PKL & tanda tangan...',
          progressPercent: 90,
        });

        const { blobUrl, filename } = await generateRaporPklSinglePdf(raporItem);
        finishRender(blobUrl, filename, `Rapor PKL ${student.nama_siswa} berhasil dibuat!`);
        toast.success(`Pratinjau Rapor PKL ${student.nama_siswa} (2 Halaman) dibuka di tab baru`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failRender(msg);
        toast.error(`Gagal membuat PDF Rapor PKL: ${msg}`);
      } finally {
        setPdfLoading((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    [selectedKelas, classList, activeYear, activeSemester, user, setPdfLoading, resolveWaliKelas]
  );

  // ── 2. Cetak Rapor PKL Batch Sekelas ──
  const handleBatchPrintRaporPkl = useCallback(async () => {
    if (!selectedKelas) {
      toast.error('Pilih rombel / kelas terlebih dahulu');
      return;
    }
    const { startRender, updateProgress, finishRender, failRender } = useRaporRenderStore.getState();
    setIsBatchPklPrinting(true);
    startRender('Kompilasi Rapor PKL Sekelas', 1, 'Menghubungkan ke pangkalan data Hubin...');
    updateProgress({ stage: 'fetching', progressPercent: 15 });
    toast.info('Menyiapkan kompilasi Rapor PKL Sekelas...');
    try {
      const res = (await hubinApi.getPenempatan({
        kelas_id: selectedKelas,
        tahun_pelajaran_id: activeYear?.id,
        limit: 200,
      })) as unknown as HubinPlacementResponse;

      const rawList = res?.list || (Array.isArray(res?.data) ? res.data : (res?.data as { list?: PlacementRecord[] })?.list) || [];
      const placementList: PlacementRecord[] = Array.isArray(rawList) ? rawList : [];

      if (!placementList || placementList.length === 0) {
        const warningMsg = 'Tidak ada siswa di kelas ini yang memiliki data penempatan PKL.';
        failRender(warningMsg);
        toast.warning(warningMsg);
        return;
      }

      updateProgress({
        stage: 'processing',
        stageText: `Mengumpulkan profil mitra & penempatan ${placementList.length} siswa...`,
        progressPercent: 35,
        total: placementList.length,
      });

      const [sekolahRes, tenantRes, raporSettingsRes] = await Promise.allSettled([
        sekolahApi.getProfile(),
        getMyTenant().catch(() => null),
        raporApi.getRaporSettings({
          tahun_pelajaran_id: activeYear?.id,
          semester_id: activeSemester?.id,
        }).catch(() => null),
      ]);
      const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
      const tenantInfo = tenantRes.status === 'fulfilled' ? tenantRes.value : null;
      const raporSettings = raporSettingsRes.status === 'fulfilled' ? (raporSettingsRes.value?.data || raporSettingsRes.value) : null;
      const currentKelasObj = (classList ?? []).find((k) => k.id === selectedKelas);
      const extUser = user as unknown as ExtendedUserContext | null;
      const walasInfo = resolveWaliKelas(selectedKelas);

      const isGenap = Boolean(
        (activeSemester?.nama || activeSemester?.nama_semester || '').toLowerCase().includes('genap') ||
        (activeSemester?.nama || '').toLowerCase().includes('2')
      );

      const resolvedKota = raporSettings?.tempat_terbit || sekolah?.kota || tenantInfo?.city || 'Purwakarta';
      const resolvedKepsekNama = raporSettings?.kepsek_nama || sekolah?.kepala_sekolah || tenantInfo?.kepala_sekolah || '';
      const resolvedKepsekNip = raporSettings?.kepsek_nip || sekolah?.nip_kepala || tenantInfo?.nip_kepala || '';

      let defaultDateVal = isGenap ? raporSettings?.tanggal_rapor_genap : raporSettings?.tanggal_rapor_ganjil;
      if (!defaultDateVal) defaultDateVal = raporSettings?.tanggal_rapor;

      const raporItems: RaporPklItemData[] = (placementList ?? []).map((placement: PlacementRecord) => {
        const s = placement.Siswa || {};

        let effectiveDateVal = defaultDateVal;
        if (!effectiveDateVal && (placement as any)?.referensi_sertifikat?.tanggal_terbit) {
          effectiveDateVal = (placement as any).referensi_sertifikat.tanggal_terbit;
        }

        let formattedTanggalTerbit = formatTanggalIndonesia(new Date());
        if (effectiveDateVal) {
          const parts = String(effectiveDateVal).split('-');
          if (parts.length === 3) {
            const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
            formattedTanggalTerbit = `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1]} ${parts[0]}`;
          } else {
            formattedTanggalTerbit = formatTanggalIndonesia(effectiveDateVal);
          }
        }

        return {
          siswa: {
            id: s.id || placement.siswa_id || '',
            nama_siswa: s.nama_siswa || 'Siswa',
            nis: s.nis || '-',
            nisn: s.nisn || '-',
            nama_kelas: currentKelasObj?.nama_kelas || currentKelasObj?.nama || s.Kelas?.nama_kelas || '',
            program_keahlian:
              s.Kelas?.Jurusan?.ProgramKeahlian?.nama ||
              s.Jurusan?.ProgramKeahlian?.nama ||
              (placement as any)?.program_keahlian ||
              currentKelasObj?.nama_kelas ||
              '-',
            konsentrasi_keahlian:
              s.Kelas?.Jurusan?.nama ||
              s.Jurusan?.nama ||
              (placement as any)?.konsentrasi_keahlian ||
              currentKelasObj?.nama_kelas ||
              '',
          },
          pkl: {
            mitra_nama: placement.Mitra?.nama || placement.mitra_nama || 'DUDI MITRA',
            mitra_alamat: placement.alamat_dudi || placement.Mitra?.alamat || '',
            tanggal_mulai: placement.tanggal_mulai,
            tanggal_selesai: placement.tanggal_selesai,
            instruktur_nama: placement.instruktur_nama || placement.Mitra?.pic_nama || placement.penanggung_jawab_nama || '',
            pembimbing_nama: placement.Pembimbing?.nama_guru || placement.Pembimbing?.nama || '',
            pembimbing_nip: placement.Pembimbing?.nip || '',
            catatan_pkl: placement.catatan_pkl || '',
            deskripsi_tp: placement.deskripsi_tp || '',
            sakit_pkl: placement.sakit_pkl ?? 0,
            izin_pkl: placement.izin_pkl ?? 0,
            alpa_pkl: placement.alpa_pkl ?? 0,
          },
          penilaian: {
            hard_kompetensi_teknis: placement.hard_kompetensi_teknis ?? null,
            hard_sop_k3lh: placement.hard_sop_k3lh ?? null,
            hard_alur_bisnis: placement.hard_alur_bisnis ?? null,
            soft_kedisiplinan: placement.soft_kedisiplinan ?? null,
            soft_kerajinan_inisiatif: placement.soft_kerajinan_inisiatif ?? null,
            soft_kerjasama: placement.soft_kerjasama ?? null,
            soft_kejujuran: placement.soft_kejujuran ?? null,
            soft_tanggung_jawab: placement.soft_tanggung_jawab ?? null,
            nilai_akhir_pkl: placement.nilai_akhir_pkl ?? null,
            predikat_pkl: placement.predikat_pkl || null,
          },
          sekolah: {
            nama: sekolah?.nama || tenantInfo?.name || 'SMK NEGERI 1 PLERED',
            kota: resolvedKota,
            kepala_sekolah: resolvedKepsekNama,
            nip_kepala: resolvedKepsekNip,
          },
          wali_kelas: {
            nama: walasInfo.nama,
            nip: walasInfo.nip,
          },
          tahun_pelajaran: activeYear?.nama || '',
          semester: activeSemester?.nama || '',
          tanggal_terbit: formattedTanggalTerbit,
        };
      });

      updateProgress({
        stage: 'rendering',
        stageText: `Merender dokumen Rapor PKL Sekelas (${raporItems.length} siswa)...`,
        progressPercent: 40,
        total: raporItems.length,
      });

      const { blobUrl, filename } = await generateRaporPklBatchPdf(
        raporItems,
        currentKelasObj?.nama_kelas || 'Kelas',
        (current, total, studentName) => {
          const percent = Math.min(99, 40 + Math.round((current / total) * 58));
          updateProgress({
            stage: 'rendering',
            stageText: `Merender Rapor PKL Siswa (${current}/${total})...`,
            progressPercent: percent,
            current,
            total,
            detail: `Siswa: ${studentName}`,
          });
        }
      );

      finishRender(blobUrl, filename, `Kompilasi Rapor PKL Sekelas (${raporItems.length} Siswa) berhasil dibuat!`);
      toast.success(`Pratinjau Rapor PKL Sekelas (${raporItems.length} Siswa, 2 Halaman per Siswa) dibuka di tab baru`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failRender(msg);
      toast.error(`Gagal membuat PDF Batch Rapor PKL: ${msg}`);
    } finally {
      setIsBatchPklPrinting(false);
    }
  }, [selectedKelas, classList, activeYear, activeSemester, user, resolveWaliKelas]);

  // ── 3. Cetak Sertifikat PKL Single (Langsung ke PDF Viewer / Tab Baru) ──
  const handlePrintSertifikatPkl = useCallback(
    async (student: LegerStudent) => {
      if (!student.dokumen_eligibility?.sertifikat_pkl?.eligible) {
        toast.warning(
          `Sertifikat PKL terkunci: ${student.dokumen_eligibility?.sertifikat_pkl?.reason || 'Belum memenuhi syarat'}`
        );
        return;
      }
      const key = `cert_${student.id}`;
      const { startRender, updateProgress, finishRender, failRender } = useRaporRenderStore.getState();
      setPdfLoading((prev) => ({ ...prev, [key]: true }));
      startRender(`Sertifikat PKL - ${student.nama_siswa}`, 1, `Mengambil data penempatan PKL ${student.nama_siswa}...`);
      updateProgress({ stage: 'fetching', progressPercent: 20 });
      try {
        const res = (await hubinApi.getPenempatan({
          search: student.nis || student.nama_siswa,
          kelas_id: selectedKelas,
          tahun_pelajaran_id: activeYear?.id,
          limit: 20,
        })) as unknown as HubinPlacementResponse;

        const rawList = res?.list || (Array.isArray(res?.data) ? res.data : (res?.data as { list?: PlacementRecord[] })?.list) || [];
        const placementList: PlacementRecord[] = Array.isArray(rawList) ? rawList : [];

        // Prioritaskan record penempatan yang sudah memiliki nilai dan paling mutakhir
        const matchingPlacements = placementList.filter(
          (p: PlacementRecord) =>
            p.siswa_id === student.id ||
            p.Siswa?.id === student.id ||
            p.Siswa?.nis === student.nis
        );
        const placement = matchingPlacements.sort((a, b) => {
          const aHasScore = (a as any).nilai_akhir_pkl != null ? 1 : 0;
          const bHasScore = (b as any).nilai_akhir_pkl != null ? 1 : 0;
          if (bHasScore !== aHasScore) return bHasScore - aHasScore;
          return new Date((b as any).updated_at || 0).getTime() - new Date((a as any).updated_at || 0).getTime();
        })[0];

        if (!placement?.id) {
          const warningMsg = `Siswa ${student.nama_siswa} belum memiliki data penempatan PKL di modul Hubin.`;
          failRender(warningMsg);
          toast.warning(warningMsg);
          return;
        }

        updateProgress({
          stage: 'processing',
          stageText: 'Mengambil data nilai sertifikat & pangkalan DUDI...',
          progressPercent: 50,
        });

        const [certRes, sekolahRes, tenantRes] = await Promise.allSettled([
          hubinApi.getSertifikatPklData(placement.id),
          sekolahApi.getProfile(),
          getMyTenant().catch(() => null),
        ]);

        const certDetail = certRes.status === 'fulfilled' ? (certRes.value?.data || certRes.value) : null;
        const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
        const rawTenant = tenantRes.status === 'fulfilled' ? tenantRes.value : null;
        const tenantData = (rawTenant as any)?.data?.data || (rawTenant as any)?.data || rawTenant || null;
        const authTenant = (user as any)?.tenant || useAuthStore.getState().user?.tenant;
        const tenantInfo = { ...(authTenant || {}), ...(tenantData || {}) };
        const currentKelasObj = (classList ?? []).find((k) => k.id === selectedKelas);

        const certData = buildCertPrintData(
          placement,
          certDetail,
          sekolah,
          tenantInfo,
          currentKelasObj,
          activeYear,
          activeSemester
        );

        const printSettings = getStoredSertifikatSettings();
        const logoDaerahUrl = certData.sekolah?.logo_daerah || null;
        const logoSekolahUrl = certData.sekolah?.logo_url || null;

        const [logoDaerahBase64, logoSekolahBase64] = await Promise.all([
          printSettings.showLogoKiri !== false ? resolveCoverImageBase64(logoDaerahUrl) : Promise.resolve(null),
          printSettings.showLogoKanan ? resolveCoverImageBase64(logoSekolahUrl) : Promise.resolve(null),
        ]);

        updateProgress({
          stage: 'rendering',
          stageText: 'Merender piagam depan & daftar nilai PKL resmi...',
          progressPercent: 85,
        });

        const isClassicExtended = printSettings.templateVariant === 'CLASSIC_EXTENDED';
        const { blobUrl, filename } = await generateSertifikatSinglePdf(certData, {
          logoDaerahBase64,
          logoSekolahBase64,
          showDudiName: printSettings.showDudiName,
          showPicName: printSettings.showPicName,
          picJabatan: printSettings.overrideJabatan || undefined,
          templateVariant: isClassicExtended ? 'CLASSIC_EXTENDED' : 'CLASSIC_FORMAL',
          showDefaultKop: printSettings.showDefaultKop,
          customIntroText: printSettings.customIntroText,
          customFooterNote: printSettings.customFooterNote,
          periodeMulai: certData.tanggal_mulai,
          periodeSelesai: certData.tanggal_selesai,
          frontSigners: resolveActivePklSigners(
            printSettings.sigPreset,
            printSettings.customSigners,
            certData,
            {
              showDudiName: printSettings.showDudiName,
              showPicName: printSettings.showPicName,
              overrideJabatan: printSettings.overrideJabatan,
              kaprogName: orgSigners.kaprogName,
              kaprogNip: orgSigners.kaprogNip,
              wakaHubinName: orgSigners.wakaHubinName,
              wakaHubinNip: orgSigners.wakaHubinNip,
            }
          ),
          backSigners: resolveActiveBackPklSigners(
            printSettings.backSigPreset,
            printSettings.backCustomSigners,
            certData,
            {
              showDudiName: printSettings.showDudiName,
              showPicName: printSettings.showPicName,
              overrideJabatan: printSettings.overrideJabatan,
              kaprogName: orgSigners.kaprogName,
              kaprogNip: orgSigners.kaprogNip,
              wakaHubinName: orgSigners.wakaHubinName,
              wakaHubinNip: orgSigners.wakaHubinNip,
            }
          ),
        });

        finishRender(blobUrl, filename, `Sertifikat PKL ${student.nama_siswa} berhasil dibuat!`);
        toast.success(`Pratinjau Sertifikat PKL ${student.nama_siswa} (2 Halaman) dibuka di tab baru`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failRender(msg);
        toast.error(`Gagal membuat PDF Sertifikat PKL: ${msg}`);
      } finally {
        setPdfLoading((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    [selectedKelas, classList, activeYear, activeSemester, showLogoKananSertifikat, setPdfLoading]
  );

  // ── 4. Cetak Sertifikat PKL Batch Sekelas (Gabungan 1 File PDF) ──
  const handleBatchPrintSertifikatPkl = useCallback(async () => {
    if (!selectedKelas) {
      toast.error('Pilih rombel / kelas terlebih dahulu');
      return;
    }

    const hasRosterContext = students.length > 0;
    const eligibleStudentIds = new Set(
      students
        .filter((s) => Boolean(s.dokumen_eligibility?.sertifikat_pkl?.eligible))
        .map((s) => s.id)
    );

    if (hasRosterContext && eligibleStudentIds.size === 0) {
      toast.warning('Belum ada siswa di kelas ini yang memenuhi syarat cetak Sertifikat PKL.');
      return;
    }

    const { startRender, updateProgress, finishRender, failRender } = useRaporRenderStore.getState();
    setIsBatchSertifikatPrinting(true);
    startRender('Kompilasi Sertifikat PKL Sekelas', 1, 'Menghubungkan ke pangkalan data Hubin...');
    updateProgress({ stage: 'fetching', progressPercent: 15 });
    toast.info('Menyiapkan kompilasi Sertifikat PKL Sekelas...');
    try {
      const res = (await hubinApi.getPenempatan({
        kelas_id: selectedKelas,
        tahun_pelajaran_id: activeYear?.id,
        limit: 200,
      })) as unknown as HubinPlacementResponse;

      const rawList = res?.list || (Array.isArray(res?.data) ? res.data : (res?.data as { list?: PlacementRecord[] })?.list) || [];
      const placementList: PlacementRecord[] = Array.isArray(rawList) ? rawList : [];

      if (!placementList || placementList.length === 0) {
        const warningMsg = 'Tidak ada siswa di kelas ini yang memiliki data penempatan PKL.';
        failRender(warningMsg);
        toast.warning(warningMsg);
        return;
      }

      // Deduplikasi placement per siswa: prioritaskan SELESAI, memiliki nilai & paling mutakhir
      const studentPlacementMap = new Map<string, PlacementRecord>();
      const sortedPlacements = [...placementList]
        .filter((p) => String(p.status || '').toUpperCase() !== 'BATAL')
        .sort((a, b) => {
          const aDone = String(a.status || '').toUpperCase() === 'SELESAI' ? 1 : 0;
          const bDone = String(b.status || '').toUpperCase() === 'SELESAI' ? 1 : 0;
          if (bDone !== aDone) return bDone - aDone;
          const aHasScore = a.nilai_akhir_pkl != null ? 1 : 0;
          const bHasScore = b.nilai_akhir_pkl != null ? 1 : 0;
          if (bHasScore !== aHasScore) return bHasScore - aHasScore;
          return new Date((b as any).updated_at || 0).getTime() - new Date((a as any).updated_at || 0).getTime();
        });
      sortedPlacements.forEach((p) => {
        const sId = p.siswa_id || p.Siswa?.id;
        if (sId && !studentPlacementMap.has(sId)) {
          studentPlacementMap.set(sId, p);
        }
      });
      const uniquePlacements = Array.from(studentPlacementMap.values());

      // Filter ketat hanya siswa yang benar-benar layak (no bypass)
      const eligiblePlacements = uniquePlacements.filter((p) => {
        const sId = p.siswa_id || p.Siswa?.id;
        if (hasRosterContext && (!sId || !eligibleStudentIds.has(sId))) {
          return false;
        }
        const statusOk = String(p.status || '').toUpperCase() === 'SELESAI';
        const scoreOk = p.nilai_akhir_pkl != null && Number(p.nilai_akhir_pkl) >= 70;
        return statusOk && scoreOk;
      });

      if (eligiblePlacements.length === 0) {
        const warningMsg = 'Belum ada siswa di kelas ini yang memenuhi syarat ketat cetak Sertifikat PKL.';
        failRender(warningMsg);
        toast.warning(warningMsg);
        return;
      }

      const [sekolahRes, tenantRes] = await Promise.allSettled([
        sekolahApi.getProfile(),
        getMyTenant().catch(() => null),
      ]);
      const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
      const rawTenant = tenantRes.status === 'fulfilled' ? tenantRes.value : null;
      const tenantData = (rawTenant as any)?.data?.data || (rawTenant as any)?.data || rawTenant || null;
      const authTenant = (user as any)?.tenant || useAuthStore.getState().user?.tenant;
      const tenantInfo = { ...(authTenant || {}), ...(tenantData || {}) };
      const currentKelasObj = (classList ?? []).find((k) => k.id === selectedKelas);

      const printSettings = getStoredSertifikatSettings();
      const shouldShowLogoKiri = printSettings.showLogoKiri !== false;
      const shouldShowLogoKanan = printSettings.showLogoKanan ?? showLogoKananSertifikat;

      const logoSekolahUrl = shouldShowLogoKanan ? (tenantInfo?.logo_url || sekolah?.logo_url || null) : null;
      const logoDaerahUrl = shouldShowLogoKiri ? (tenantInfo?.logo_daerah_url || sekolah?.logo_daerah || null) : null;

      const [logoDaerahBase64, logoSekolahBase64] = await Promise.all([
        logoDaerahUrl ? resolveCoverImageBase64(logoDaerahUrl) : Promise.resolve(null),
        logoSekolahUrl ? resolveCoverImageBase64(logoSekolahUrl) : Promise.resolve(null),
      ]);

      updateProgress({
        stage: 'processing',
        stageText: `Memverifikasi & mengumpulkan data sertifikat ${eligiblePlacements.length} siswa layak...`,
        progressPercent: 30,
        total: eligiblePlacements.length,
      });

      // Fetch detailed cert data in parallel (fail-closed jika backend menolak 403)
      const certPromises = eligiblePlacements.map(async (placement) => {
        try {
          if (!placement.id) return null;
          const certRes = await hubinApi.getSertifikatPklData(placement.id);
          const certDetail = certRes?.data || certRes;
          if (!certDetail || certDetail?.sertifikat_eligibility?.eligible === false) {
            return null;
          }
          return buildCertPrintData(
            placement,
            certDetail,
            sekolah,
            tenantInfo,
            currentKelasObj,
            activeYear,
            activeSemester
          );
        } catch {
          return null;
        }
      });

      const certItemsRaw = await Promise.all(certPromises);
      const certItems = certItemsRaw.filter((c): c is SertifikatPklPrintData => Boolean(c));
      const totalBaseline = hasRosterContext ? students.length : uniquePlacements.length;
      const skippedCount = Math.max(0, totalBaseline - certItems.length);

      if (certItems.length === 0) {
        const warningMsg = 'Tidak ada data sertifikat siswa yang lolos verifikasi kelayakan.';
        failRender(warningMsg);
        toast.warning(warningMsg);
        return;
      }

      updateProgress({
        stage: 'rendering',
        stageText: `Merender dokumen Sertifikat PKL Sekelas (${certItems.length} siswa)...`,
        progressPercent: 50,
        total: certItems.length,
      });

      const isClassicExtended = printSettings.templateVariant === 'CLASSIC_EXTENDED';
      const { blobUrl, filename } = await generateSertifikatBatchPdf(
        certItems,
        currentKelasObj?.nama_kelas || 'Kelas',
        (current, total, studentName) => {
          const percent = Math.min(99, 50 + Math.round((current / total) * 48));
          updateProgress({
            stage: 'rendering',
            stageText: `Merender Sertifikat PKL Siswa (${current}/${total})...`,
            progressPercent: percent,
            current,
            total,
            detail: `Siswa: ${studentName}`,
          });
        },
        {
          logoDaerahBase64,
          logoSekolahBase64,
          showPicName: printSettings.showPicName,
          showDudiName: printSettings.showDudiName,
          picJabatan: printSettings.overrideJabatan || undefined,
          templateVariant: isClassicExtended ? 'CLASSIC_EXTENDED' : 'CLASSIC_FORMAL',
          showDefaultKop: printSettings.showDefaultKop,
          customIntroText: printSettings.customIntroText,
          customFooterNote: printSettings.customFooterNote,
          resolveFrontSigners: (item) =>
            resolveActivePklSigners(
              printSettings.sigPreset,
              printSettings.customSigners,
              item,
              {
                showDudiName: printSettings.showDudiName,
                showPicName: printSettings.showPicName,
                overrideJabatan: printSettings.overrideJabatan,
                kaprogName: orgSigners.kaprogName,
                kaprogNip: orgSigners.kaprogNip,
                wakaHubinName: orgSigners.wakaHubinName,
                wakaHubinNip: orgSigners.wakaHubinNip,
              }
            ),
          resolveBackSigners: (item) =>
            resolveActiveBackPklSigners(
              printSettings.backSigPreset,
              printSettings.backCustomSigners,
              item,
              {
                showDudiName: printSettings.showDudiName,
                showPicName: printSettings.showPicName,
                overrideJabatan: printSettings.overrideJabatan,
                kaprogName: orgSigners.kaprogName,
                kaprogNip: orgSigners.kaprogNip,
                wakaHubinName: orgSigners.wakaHubinName,
                wakaHubinNip: orgSigners.wakaHubinNip,
              }
            ),
        }
      );

      finishRender(blobUrl, filename, `Kompilasi Sertifikat PKL Sekelas (${certItems.length} Siswa) berhasil dibuat!`);
      toast.success(
        skippedCount > 0
          ? `${certItems.length} Sertifikat PKL dicetak (${skippedCount} siswa dilewati karena belum memenuhi syarat).`
          : `Pratinjau Sertifikat PKL Sekelas (${certItems.length} Siswa, 2 Halaman per Siswa) dibuka di tab baru`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failRender(msg);
      toast.error(`Gagal membuat PDF Batch Sertifikat PKL: ${msg}`);
    } finally {
      setIsBatchSertifikatPrinting(false);
    }
  }, [selectedKelas, classList, activeYear, activeSemester, showLogoKananSertifikat, students, user]);

  // Legacy helper
  const handleOpenSertifikatPkl = useCallback(
    async (student: LegerStudent): Promise<string | null> => {
      try {
        const res = (await hubinApi.getPenempatan({
          search: student.nis || student.nama_siswa,
          kelas_id: selectedKelas,
          tahun_pelajaran_id: activeYear?.id,
          limit: 20,
        })) as unknown as HubinPlacementResponse;

        const rawList = res?.list || (Array.isArray(res?.data) ? res.data : (res?.data as { list?: PlacementRecord[] })?.list) || [];
        const placementList: PlacementRecord[] = Array.isArray(rawList) ? rawList : [];

        // Prioritaskan record penempatan yang sudah memiliki nilai dan paling mutakhir
        const matchingPlacements = placementList.filter(
          (p: PlacementRecord) =>
            p.siswa_id === student.id ||
            p.Siswa?.id === student.id ||
            p.Siswa?.nis === student.nis
        );
        const placement = matchingPlacements.sort((a, b) => {
          const aHasScore = (a as any).nilai_akhir_pkl != null ? 1 : 0;
          const bHasScore = (b as any).nilai_akhir_pkl != null ? 1 : 0;
          if (bHasScore !== aHasScore) return bHasScore - aHasScore;
          return new Date((b as any).updated_at || 0).getTime() - new Date((a as any).updated_at || 0).getTime();
        })[0];

        if (!placement?.id) {
          toast.warning(`Siswa ${student.nama_siswa} belum memiliki data penempatan PKL di modul Hubin.`);
          return null;
        }

        return placement.id;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        toast.error(`Gagal memeriksa data penempatan PKL: ${msg}`);
        return null;
      }
    },
    [selectedKelas]
  );

  return {
    handlePrintRaporPkl,
    handleBatchPrintRaporPkl,
    handlePrintSertifikatPkl,
    handleBatchPrintSertifikatPkl,
    handleOpenSertifikatPkl,
    isBatchPklPrinting,
    isBatchSertifikatPrinting,
    showLogoKananSertifikat,
    toggleShowLogoKananSertifikat,
  };
}
