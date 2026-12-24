import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getStrukturTree } from '@/api/academic/strukturOrganisasi.api';
import { raporApi } from '@/api/rapor.api';
import { sekolahApi } from '@/api/academic/sekolah.api';
import { formatIndoDate } from '@/utils/print/rapor/raporShared';
import { useAuthStore } from '@/store/authStore';

export interface SignerPerson {
  roleTitle: string;
  personName: string;
  nip?: string;
  statusBadge?: string;
  isAssigned: boolean;
  assignmentFlag?: string;
  customTitle?: string;
  signatureImage?: string; // Digital signature image URL or Base64 data URL
}

export interface UseDocumentSignersParams {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  jurusanId?: string;
  titimangsaCity?: string;
  titimangsaDate?: string;
  skipFetch?: boolean;
  customSigners?: {
    kepsek?: Partial<SignerPerson>;
    walas?: Partial<SignerPerson>;
    kaprog?: Partial<SignerPerson>;
    unit?: Partial<SignerPerson>;
    parent?: Partial<SignerPerson>;
    dudi?: Partial<SignerPerson>;
    wakaKurikulum?: Partial<SignerPerson>;
    wakaKesiswaan?: Partial<SignerPerson>;
    wakaSarpras?: Partial<SignerPerson>;
    wakaHubin?: Partial<SignerPerson>;
    kepalaTu?: Partial<SignerPerson>;
    kabeng?: Partial<SignerPerson>;
    toolman?: Partial<SignerPerson>;
    koordinatorBk?: Partial<SignerPerson>;
    ketuaKoperasi?: Partial<SignerPerson>;
    bendaharaKoperasi?: Partial<SignerPerson>;
    sekretarisKoperasi?: Partial<SignerPerson>;
    pengawasKoperasi?: Partial<SignerPerson>;
    manajerTokoKoperasi?: Partial<SignerPerson>;
    bkk?: Partial<SignerPerson>;
    pembinaEskul?: Partial<SignerPerson>;
    pembinaTaruna?: Partial<SignerPerson>;
    tuKeuangan?: Partial<SignerPerson>;
    tuPersuratan?: Partial<SignerPerson>;
    tuKepegawaian?: Partial<SignerPerson>;
    tuSarpras?: Partial<SignerPerson>;
    petugasGerbang?: Partial<SignerPerson>;
    petugasKelas?: Partial<SignerPerson>;
    pengawasUjian?: Partial<SignerPerson>;
    pengawas2Ujian?: Partial<SignerPerson>;
    proktorUjian?: Partial<SignerPerson>;
  };
}

export interface DocumentSignersResult {
  city: string;
  dateStr: string;
  titimangsa: string;
  kepsek: SignerPerson;
  walas: SignerPerson;
  kaprog: SignerPerson;
  wakaKurikulum: SignerPerson;
  wakaKesiswaan: SignerPerson;
  wakaSarpras: SignerPerson;
  wakaHubin: SignerPerson;
  kepalaTu: SignerPerson;
  kabeng: SignerPerson;
  toolman: SignerPerson;
  koordinatorBk: SignerPerson;
  ketuaKoperasi: SignerPerson;
  bendaharaKoperasi: SignerPerson;
  sekretarisKoperasi: SignerPerson;
  pengawasKoperasi: SignerPerson;
  manajerTokoKoperasi: SignerPerson;
  bkk: SignerPerson;
  pembinaEskul: SignerPerson;
  pembinaTaruna: SignerPerson;
  tuKeuangan: SignerPerson;
  tuPersuratan: SignerPerson;
  tuKepegawaian: SignerPerson;
  tuSarpras: SignerPerson;
  petugasGerbang: SignerPerson;
  petugasKelas: SignerPerson;
  pengawasUjian: SignerPerson;
  pengawas2Ujian: SignerPerson;
  proktorUjian: SignerPerson;
  parent: SignerPerson;
  dudi: SignerPerson;
  isLoading: boolean;
  getByPositionCode: (
    codes: string | string[],
    options?: {
      unitId?: string;
      kelasId?: string;
      flag?: string;
      fallbackRoleTitle?: string;
    }
  ) => SignerPerson;
}

/**
 * Normalizes NIP by removing leading prefixes and trimming.
 * Returns clean digits or empty string if absent/invalid.
 */
export const cleanNipValue = (rawNip?: string | null): string => {
  if (!rawNip) return '';
  const cleaned = String(rawNip).replace(/^NIP\.?\s*/i, '').trim();
  if (cleaned === '-' || cleaned.toLowerCase() === 'null' || cleaned.toLowerCase() === 'undefined') {
    return '';
  }
  return cleaned;
};

/**
 * Deterministically resolves the primary leader / coordinator from a list of assignments.
 * Priority:
 * 1. is_leader === true && is_active !== false
 * 2. assignment_flag matches preferredFlag && is_active !== false
 * 3. is_active !== false
 * 4. First available assignment
 */
export const resolveLeaderAssignment = (assigns: any[] = [], preferredFlag?: string): any | null => {
  if (!assigns || assigns.length === 0) return null;

  // 1. Explicit leader flag
  const leader = assigns.find((a: any) => a.is_leader === true && a.is_active !== false);
  if (leader) return leader;

  // 2. Preferred flag match
  if (preferredFlag) {
    const byFlag = assigns.find((a: any) => a.assignment_flag === preferredFlag && a.is_active !== false);
    if (byFlag) return byFlag;
  }

  // 3. Active member
  const active = assigns.find((a: any) => a.is_active !== false);
  if (active) return active;

  return assigns[0];
};

/**
 * 🏛️ SSOT Document Signers Hook
 * Resolves official signatories (Kepala Sekolah, Wali Kelas, Kaprog, Waka, Staf)
 * directly from OrganizationalAssignment (prioritizing is_leader: true), RaporSettings, and School Profile.
 */
export const useDocumentSigners = (params: UseDocumentSignersParams = {}): DocumentSignersResult => {
  const {
    tahunPelajaranId,
    semesterId,
    kelasId,
    jurusanId,
    titimangsaCity,
    titimangsaDate,
    skipFetch = false,
    customSigners,
  } = params;

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const canFetchAuthSigners = !skipFetch && isAuthenticated;

  // 1. Fetch Active Organizational Structure Tree (Positions & Active Assignments)
  const { data: strukturTreeRes, isLoading: isLoadingStruktur } = useQuery({
    queryKey: ['academic-struktur-tree-signers', tahunPelajaranId || 'active'],
    queryFn: () =>
      getStrukturTree(
        tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : undefined
      ).catch(() => null),
    enabled: canFetchAuthSigners,
    staleTime: 5 * 60 * 1000,
  });

  // 2. Fetch Rapor Settings for academic slot overrides
  const { data: raporSettingsRes, isLoading: isLoadingRaporSettings } = useQuery({
    queryKey: ['rapor-settings-signers', tahunPelajaranId, semesterId],
    queryFn: () =>
      raporApi.getRaporSettings({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      }).catch(() => null),
    enabled: canFetchAuthSigners,
    staleTime: 5 * 60 * 1000,
  });

  // 3. Fetch Sekolah Profile for fallback
  const { data: sekolahRes, isLoading: isLoadingSekolah } = useQuery({
    queryKey: ['sekolah-profile-signers'],
    queryFn: () => sekolahApi.getProfile().catch(() => null),
    enabled: canFetchAuthSigners,
    staleTime: 10 * 60 * 1000,
  });

  const strukturTree = useMemo<Record<string, any[]>>(() => {
    const raw = (strukturTreeRes as any)?.data ?? strukturTreeRes;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as Record<string, any[]>;
    }
    return {};
  }, [strukturTreeRes]);

  const raporSettings = useMemo(() => {
    return (raporSettingsRes as any)?.data || raporSettingsRes || null;
  }, [raporSettingsRes]);

  const sekolah = useMemo(() => {
    return (sekolahRes as any)?.data || sekolahRes || null;
  }, [sekolahRes]);

  return useMemo<DocumentSignersResult>(() => {
    // ── Helper: Clean & Validate Titimangsa City ──
    const cleanTitimangsaCity = (val?: string | null): string => {
      if (!val || typeof val !== 'string') return '';
      const trimmed = val.trim();
      if (/^(tempat|-|null|undefined)$/i.test(trimmed)) return '';
      return trimmed;
    };

    const extractCityFromText = (text?: string | null): string => {
      if (!text || typeof text !== 'string') return '';
      const match = text.match(/(?:Kab\.|Kabupaten|Kota)\s+([A-Za-z\s]+?)(?:,?\s*\d{5}|$)/i);
      if (match && match[1]) {
        return match[1].trim();
      }
      return '';
    };

    // ── A. Resolve Titimangsa (City & Date) ──
    const city =
      cleanTitimangsaCity(titimangsaCity) ||
      cleanTitimangsaCity(raporSettings?.tempat_terbit) ||
      cleanTitimangsaCity(sekolah?.kota) ||
      cleanTitimangsaCity(sekolah?.kabupaten) ||
      extractCityFromText(sekolah?.alamat) ||
      'Purwakarta';

    const rawDate =
      titimangsaDate ||
      raporSettings?.tanggal_rapor_ganjil ||
      raporSettings?.tanggal_rapor ||
      raporSettings?.tanggal_rapor_genap;

    const dateStr = rawDate ? formatIndoDate(rawDate) : formatIndoDate(new Date());
    const titimangsa = `${city}, ${dateStr}`;

    // Helper: Find assignments for position codes from Struktur Tree (or raw organizationalAssigns)
    const getAssignmentsForCode = (codes: string[]): any[] => {
      const result: any[] = [];
      for (const code of codes) {
        const key = Object.keys(strukturTree).find(
          (k) => k.toUpperCase() === code.toUpperCase()
        );
        if (key && Array.isArray(strukturTree[key])) {
          for (const node of strukturTree[key]) {
            if (Array.isArray(node?.members)) {
              result.push(...node.members);
            } else if (Array.isArray(node?.organizationalAssigns)) {
              result.push(...node.organizationalAssigns);
            }
          }
        }
      }
      return result;
    };

    const extractMemberName = (assign: any): string => {
      if (!assign) return '';
      const guru = assign?.User?.Guru || assign?.User;
      const fromNested = guru?.nama_guru || guru?.nama || assign?.User?.full_name;
      if (fromNested) return String(fromNested).trim();
      if (assign?.name && assign.name !== 'Unknown') return String(assign.name).trim();
      return '';
    };

    const extractMemberNip = (assign: any): string => {
      if (!assign) return '';
      const guru = assign?.User?.Guru || assign?.User;
      if (guru?.nip) return String(guru.nip);
      if (typeof assign?.details === 'string') {
        const nipMatch = assign.details.match(/^NIP:\s*(.+)$/i);
        if (nipMatch?.[1]) return nipMatch[1].trim();
      }
      return '';
    };

    // Helper: Map assignment record to SignerPerson
    const mapAssignToSigner = (
      assign: any | null,
      fallbackRole: string,
      custom?: Partial<SignerPerson>
    ): SignerPerson => {
      const resolvedName = extractMemberName(assign);
      const personName = custom?.personName || resolvedName || fallbackRole;

      const nipRaw = custom?.nip ?? extractMemberNip(assign);
      const nip = cleanNipValue(nipRaw);
      const roleTitle = custom?.roleTitle || assign?.custom_title || fallbackRole;

      return {
        roleTitle,
        personName,
        nip,
        isAssigned: Boolean(resolvedName || custom?.personName),
        assignmentFlag: assign?.assignment_flag,
        customTitle: assign?.custom_title,
      };
    };

    // ── B. Resolve Kepala Sekolah ──
    const kepsekAssigns = getAssignmentsForCode(['KEPALA_SEKOLAH', 'KEPSEK', 'PRINCIPAL']);
    const activeKepsekAssign = resolveLeaderAssignment(kepsekAssigns);

    const kepsekName =
      customSigners?.kepsek?.personName ||
      raporSettings?.kepsek_nama ||
      extractMemberName(activeKepsekAssign) ||
      sekolah?.kepala_sekolah ||
      'Kepala Sekolah';

    const kepsekNipRaw =
      customSigners?.kepsek?.nip ??
      (raporSettings?.kepsek_nip ||
        extractMemberNip(activeKepsekAssign) ||
        sekolah?.nip_kepala_sekolah);
    const kepsekNip = cleanNipValue(kepsekNipRaw);

    const kepsekRole =
      customSigners?.kepsek?.roleTitle ||
      (raporSettings?.kepsek_status === 'PLT' ? 'Plt. Kepala Sekolah' : 'Kepala Sekolah');

    const kepsek: SignerPerson = {
      roleTitle: kepsekRole,
      personName: kepsekName,
      nip: kepsekNip,
      statusBadge: raporSettings?.kepsek_status || (activeKepsekAssign ? 'DEFINITIF' : undefined),
      isAssigned: Boolean(activeKepsekAssign || raporSettings?.kepsek_nama || sekolah?.kepala_sekolah),
    };

    // ── C. Resolve Wali Kelas ──
    const walasAssigns = getAssignmentsForCode(['WALIKELAS', 'WALI_KELAS', 'WALAS', 'HOMEROOM']);
    let matchedWalasAssign: any = null;

    if (kelasId) {
      matchedWalasAssign = walasAssigns.find(
        (a: any) =>
          a.kelas_id === kelasId &&
          (!tahunPelajaranId || !a.tahun_pelajaran_id || a.tahun_pelajaran_id === tahunPelajaranId)
      );
    }
    if (!kelasId && !matchedWalasAssign && walasAssigns.length > 0) {
      matchedWalasAssign = resolveLeaderAssignment(walasAssigns);
    }

    const walas = mapAssignToSigner(matchedWalasAssign, 'Wali Kelas', customSigners?.walas);

    // ── D. Resolve Ketua Program Keahlian (Kaprog) ──
    const kaprogAssigns = getAssignmentsForCode(['KAPROG', 'KETUA_JURUSAN', 'HEAD_OF_DEPARTMENT']);
    let matchedKaprogAssign: any = null;

    if (jurusanId) {
      matchedKaprogAssign = kaprogAssigns.find((a: any) => a.unit_id === jurusanId);
    }
    if (!matchedKaprogAssign && kaprogAssigns.length > 0) {
      matchedKaprogAssign = resolveLeaderAssignment(kaprogAssigns);
    }

    const kaprog = mapAssignToSigner(matchedKaprogAssign, 'Ketua Program Keahlian', customSigners?.kaprog);

    // ── E. Resolve Waka Kurikulum (Leader Priority) ──
    const kurikulumAssigns = getAssignmentsForCode(['WAKA_KURIKULUM', 'KURIKULUM']);
    const kurikulumAssign = resolveLeaderAssignment(kurikulumAssigns, 'WAKA_KURIKULUM');
    const wakaKurikulum = mapAssignToSigner(kurikulumAssign, 'Waka. Bidang Kurikulum', customSigners?.wakaKurikulum);

    // ── F. Resolve Waka Kesiswaan (Leader Priority) ──
    const kesiswaanAssigns = getAssignmentsForCode(['WAKA_KESISWAAN', 'KESISWAAN']);
    const kesiswaanAssign = resolveLeaderAssignment(kesiswaanAssigns, 'WAKA_KESISWAAN');
    const wakaKesiswaan = mapAssignToSigner(kesiswaanAssign, 'Waka. Bidang Kesiswaan', customSigners?.wakaKesiswaan);

    // ── G. Resolve Waka Sarpras (Leader Priority) ──
    const sarprasAssigns = getAssignmentsForCode(['WAKA_SARPRAS', 'SARPRAS']);
    const sarprasAssign = resolveLeaderAssignment(sarprasAssigns, 'WAKA_SARPRAS');
    const wakaSarpras = mapAssignToSigner(sarprasAssign, 'Waka. Bidang Sarana & Prasarana', customSigners?.wakaSarpras);

    // ── H. Resolve Waka Hubin (Leader Priority) ──
    const hubinAssigns = getAssignmentsForCode(['WAKA_HUBIN', 'HUBIN', 'KOORDINATOR_PKL']);
    const hubinAssign = resolveLeaderAssignment(hubinAssigns, 'WAKA_HUBIN');
    const wakaHubin = mapAssignToSigner(hubinAssign, 'Waka. Bidang Hubungan Industri', customSigners?.wakaHubin);

    // ── I. Resolve Kepala TU ──
    const tuAssigns = getAssignmentsForCode(['TU_KEPALA', 'KEPALA_TU', 'TU']);
    const tuAssign = resolveLeaderAssignment(tuAssigns, 'KOORDINATOR_TU');
    const kepalaTu = mapAssignToSigner(tuAssign, 'Kepala Tata Usaha', customSigners?.kepalaTu);

    // ── J. Resolve Kepala Bengkel (Kabeng) ──
    const kabengAssigns = getAssignmentsForCode(['KABENG', 'KEPALA_BENGKEL']);
    let matchedKabengAssign: any = null;
    if (jurusanId) {
      matchedKabengAssign = kabengAssigns.find((a: any) => a.unit_id === jurusanId);
    }
    if (!matchedKabengAssign && kabengAssigns.length > 0) {
      matchedKabengAssign = resolveLeaderAssignment(kabengAssigns);
    }
    const kabeng = mapAssignToSigner(matchedKabengAssign, 'Kepala Bengkel', customSigners?.kabeng);

    // ── K. Resolve Toolman (Teknisi / Laboran) ──
    const toolmanAssigns = getAssignmentsForCode(['TOOLMAN', 'TEKNISI', 'LABORAN']);
    let matchedToolmanAssign: any = null;
    if (jurusanId) {
      matchedToolmanAssign = toolmanAssigns.find((a: any) => a.unit_id === jurusanId);
    }
    if (!matchedToolmanAssign && toolmanAssigns.length > 0) {
      matchedToolmanAssign = resolveLeaderAssignment(toolmanAssigns);
    }
    const toolman = mapAssignToSigner(matchedToolmanAssign, 'Toolman / Teknisi', customSigners?.toolman);

    // ── L. Resolve Koordinator BP/BK ──
    const bkAssigns = getAssignmentsForCode(['BPBK', 'BK', 'BIMBINGAN_KONSELING']);
    const bkAssign = resolveLeaderAssignment(bkAssigns, 'KOORDINATOR_BK');
    const koordinatorBk = mapAssignToSigner(bkAssign, 'Koordinator BP/BK', customSigners?.koordinatorBk);

    // ── M. Resolve Koperasi (Ketua & Bendahara) ──
    const ketuaKoperasiAssigns = getAssignmentsForCode(['KETUA_KOPERASI', 'KOPERASI_KETUA']);
    const ketuaKopAssign = resolveLeaderAssignment(ketuaKoperasiAssigns);
    const ketuaKoperasi = mapAssignToSigner(ketuaKopAssign, 'Ketua Koperasi', customSigners?.ketuaKoperasi);

    const bendaharaKopAssigns = getAssignmentsForCode(['BENDAHARA_KOPERASI', 'KOPERASI_BENDAHARA']);
    const bendaharaKopAssign = resolveLeaderAssignment(bendaharaKopAssigns);
    const bendaharaKoperasi = mapAssignToSigner(bendaharaKopAssign, 'Bendahara Koperasi', customSigners?.bendaharaKoperasi);

    const sekretarisKopAssigns = getAssignmentsForCode(['SEKRETARIS_KOPERASI', 'KOPERASI_SEKRETARIS']);
    const sekretarisKopAssign = resolveLeaderAssignment(sekretarisKopAssigns);
    const sekretarisKoperasi = mapAssignToSigner(sekretarisKopAssign, 'Sekretaris Koperasi', customSigners?.sekretarisKoperasi);

    const pengawasKopAssigns = getAssignmentsForCode(['PENGAWAS_KOPERASI', 'KOPERASI_PENGAWAS']);
    const pengawasKopAssign = resolveLeaderAssignment(pengawasKopAssigns);
    const pengawasKoperasi = mapAssignToSigner(pengawasKopAssign, 'Pengawas Koperasi', customSigners?.pengawasKoperasi);

    const manajerTokoKopAssigns = getAssignmentsForCode(['MANAJER_TOKO_KOPERASI', 'PENGELOLA_TOKO_KOPERASI']);
    const manajerTokoKopAssign = resolveLeaderAssignment(manajerTokoKopAssigns);
    const manajerTokoKoperasi = mapAssignToSigner(manajerTokoKopAssign, 'Pengelola Usaha Koperasi', customSigners?.manajerTokoKoperasi);

    // ── N. Resolve BKK (Bursa Kerja Khusus) ──
    const bkkAssigns = getAssignmentsForCode(['BKK', 'BURSA_KERJA_KHUSUS', 'KETUA_BKK']);
    const bkkAssign = resolveLeaderAssignment(bkkAssigns, 'KETUA_BKK');
    const bkk = mapAssignToSigner(bkkAssign, 'Ketua BKK', customSigners?.bkk);

    // ── O. Resolve Pembina Ekstrakurikuler ──
    const eskulAssigns = getAssignmentsForCode(['PEMBINA_ESKUL', 'ESKUL']);
    const eskulAssign = resolveLeaderAssignment(eskulAssigns);
    const pembinaEskul = mapAssignToSigner(eskulAssign, 'Pembina Ekstrakurikuler', customSigners?.pembinaEskul);

    // ── P. Resolve Pembina Taruna / Ketarunaan ──
    const tarunaAssigns = getAssignmentsForCode(['KETUA_PEMBINA_TARUNA', 'PEMBINA_TARUNA', 'KETARUNAAN']);
    const tarunaAssign = resolveLeaderAssignment(tarunaAssigns);
    const pembinaTaruna = mapAssignToSigner(tarunaAssign, 'Ketua Pembina Taruna', customSigners?.pembinaTaruna);

    // ── Q. Resolve Staf Spesifik Tata Usaha ──
    const tuKeuanganAssigns = getAssignmentsForCode(['TU_KEUANGAN', 'BENDAHARA_SEKOLAH', 'BENDAHARA']);
    const tuKeuanganAssign = resolveLeaderAssignment(tuKeuanganAssigns);
    const tuKeuangan = mapAssignToSigner(tuKeuanganAssign, 'Staf Keuangan / Bendahara', customSigners?.tuKeuangan);

    const tuPersuratanAssigns = getAssignmentsForCode(['TU_PERSURATAN', 'STAF_PERSURATAN']);
    const tuPersuratanAssign = resolveLeaderAssignment(tuPersuratanAssigns);
    const tuPersuratan = mapAssignToSigner(tuPersuratanAssign, 'Staf Persuratan', customSigners?.tuPersuratan);

    const tuKepegawaianAssigns = getAssignmentsForCode(['TU_KEPEGAWAIAN', 'KEPEGAWAIAN', 'DAPODIK']);
    const tuKepegawaianAssign = resolveLeaderAssignment(tuKepegawaianAssigns);
    const tuKepegawaian = mapAssignToSigner(tuKepegawaianAssign, 'Staf Kepegawaian & Dapodik', customSigners?.tuKepegawaian);

    const tuSarprasAssigns = getAssignmentsForCode(['TU_SARPRAS', 'STAF_SARPRAS', 'INVENTARIS']);
    const tuSarprasAssign = resolveLeaderAssignment(tuSarprasAssigns);
    const tuSarpras = mapAssignToSigner(tuSarprasAssign, 'Staf Inventaris & Logistik', customSigners?.tuSarpras);

    // ── R. Resolve Petugas Operasional (Gerbang & Kelas) ──
    const gerbangAssigns = getAssignmentsForCode(['GERBANG', 'PETUGAS_GERBANG', 'SATPAM']);
    const gerbangAssign = resolveLeaderAssignment(gerbangAssigns);
    const petugasGerbang = mapAssignToSigner(gerbangAssign, 'Petugas Absensi Gerbang', customSigners?.petugasGerbang);

    const kelasAssigns = getAssignmentsForCode(['PETUGAS_KELAS']);
    let matchedPetugasKelasAssign: any = null;
    if (kelasId) {
      matchedPetugasKelasAssign = kelasAssigns.find((a: any) => a.kelas_id === kelasId);
    }
    if (!matchedPetugasKelasAssign && kelasAssigns.length > 0) {
      matchedPetugasKelasAssign = resolveLeaderAssignment(kelasAssigns);
    }
    const petugasKelas = mapAssignToSigner(matchedPetugasKelasAssign, 'Petugas Absensi Kelas', customSigners?.petugasKelas);

    // ── S. Orang Tua / Wali Siswa ──
    const parent: SignerPerson = {
      roleTitle: customSigners?.parent?.roleTitle || 'Orang Tua / Wali,',
      personName: customSigners?.parent?.personName || '................................',
      nip: '',
      isAssigned: Boolean(customSigners?.parent?.personName),
    };

    // ── T. Mitra DUDI / Industri ──
    const dudi: SignerPerson = {
      roleTitle: customSigners?.dudi?.roleTitle || 'Pembimbing DUDI / Industri,',
      personName: customSigners?.dudi?.personName || '................................',
      nip: cleanNipValue(customSigners?.dudi?.nip),
      isAssigned: Boolean(customSigners?.dudi?.personName),
    };

    // ── U. Pengawas Ruang Ujian & Proktor CBT ──
    const pengawasAssigns = getAssignmentsForCode(['PENGAWAS_UJIAN', 'PENGAWAS_CBT', 'PENGAWAS']);
    const pengawasAssign = resolveLeaderAssignment(pengawasAssigns);
    const pengawasUjian: SignerPerson = customSigners?.pengawasUjian?.personName
      ? {
          roleTitle: customSigners.pengawasUjian.roleTitle || 'Pengawas Ruang Ujian,',
          personName: customSigners.pengawasUjian.personName,
          nip: cleanNipValue(customSigners.pengawasUjian.nip),
          isAssigned: true,
          signatureImage: customSigners.pengawasUjian.signatureImage,
        }
      : pengawasAssign
      ? mapAssignToSigner(pengawasAssign, 'Pengawas Ruang Ujian,', customSigners?.pengawasUjian)
      : {
          roleTitle: customSigners?.pengawasUjian?.roleTitle || 'Pengawas Ruang Ujian,',
          personName: '................................',
          nip: '',
          isAssigned: false,
          signatureImage: customSigners?.pengawasUjian?.signatureImage,
        };

    const proktorAssigns = getAssignmentsForCode(['PROKTOR_UJIAN', 'PROKTOR_CBT', 'PROKTOR', 'TEKNISI_CBT']);
    const proktorAssign = resolveLeaderAssignment(proktorAssigns);
    const proktorUjian: SignerPerson = customSigners?.proktorUjian?.personName
      ? {
          roleTitle: customSigners.proktorUjian.roleTitle || 'Proktor Ruang Ujian,',
          personName: customSigners.proktorUjian.personName,
          nip: cleanNipValue(customSigners.proktorUjian.nip),
          isAssigned: true,
          signatureImage: customSigners.proktorUjian.signatureImage,
        }
      : proktorAssign
      ? mapAssignToSigner(proktorAssign, 'Proktor Ruang Ujian,', customSigners?.proktorUjian)
      : {
          roleTitle: customSigners?.proktorUjian?.roleTitle || 'Proktor Ruang Ujian,',
          personName: '................................',
          nip: '',
          isAssigned: false,
          signatureImage: customSigners?.proktorUjian?.signatureImage,
        };

    const pengawas2Ujian: SignerPerson = customSigners?.pengawas2Ujian?.personName
      ? {
          roleTitle: customSigners.pengawas2Ujian.roleTitle || 'Pengawas II / Proktor Ruang,',
          personName: customSigners.pengawas2Ujian.personName,
          nip: cleanNipValue(customSigners.pengawas2Ujian.nip),
          isAssigned: true,
          signatureImage: customSigners.pengawas2Ujian.signatureImage,
        }
      : {
          roleTitle: customSigners?.pengawas2Ujian?.roleTitle || 'Pengawas II / Proktor Ruang,',
          personName: '................................',
          nip: '',
          isAssigned: false,
          signatureImage: customSigners?.pengawas2Ujian?.signatureImage,
        };

    // ── Dynamic SSOT Resolver by Position Code ──
    const getByPositionCode = (
      codes: string | string[],
      options?: {
        unitId?: string;
        kelasId?: string;
        flag?: string;
        fallbackRoleTitle?: string;
      }
    ): SignerPerson => {
      const codeArray = Array.isArray(codes) ? codes : [codes];
      const assigns = getAssignmentsForCode(codeArray);

      let matchedAssign: any = null;
      if (options?.kelasId) {
        matchedAssign = assigns.find((a: any) => a.kelas_id === options.kelasId);
      }
      if (!matchedAssign && options?.unitId) {
        matchedAssign = assigns.find((a: any) => a.unit_id === options.unitId);
      }
      if (!matchedAssign) {
        matchedAssign = resolveLeaderAssignment(assigns, options?.flag);
      }

      const defaultTitle = options?.fallbackRoleTitle || codeArray[0].replace(/_/g, ' ');
      return mapAssignToSigner(matchedAssign, defaultTitle);
    };

    return {
      city,
      dateStr,
      titimangsa,
      kepsek,
      walas,
      kaprog,
      wakaKurikulum,
      wakaKesiswaan,
      wakaSarpras,
      wakaHubin,
      kepalaTu,
      kabeng,
      toolman,
      koordinatorBk,
      ketuaKoperasi,
      bendaharaKoperasi,
      sekretarisKoperasi,
      pengawasKoperasi,
      manajerTokoKoperasi,
      bkk,
      pembinaEskul,
      pembinaTaruna,
      tuKeuangan,
      tuPersuratan,
      tuKepegawaian,
      tuSarpras,
      petugasGerbang,
      petugasKelas,
      pengawasUjian,
      pengawas2Ujian,
      proktorUjian,
      parent,
      dudi,
      isLoading: isLoadingStruktur || isLoadingRaporSettings || isLoadingSekolah,
      getByPositionCode,
    };
  }, [
    titimangsaCity,
    titimangsaDate,
    raporSettings,
    sekolah,
    strukturTree,
    customSigners,
    kelasId,
    jurusanId,
    tahunPelajaranId,
    isLoadingStruktur,
    isLoadingRaporSettings,
    isLoadingSekolah,
  ]);
};
