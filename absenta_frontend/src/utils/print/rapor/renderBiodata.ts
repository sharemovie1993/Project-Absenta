import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { normalizeStudentIdentity } from '../../academic/academicIdentityNormalizer';
import { resolveProfilePhotoUrl } from '../../../lib/utils';
import { raporApi } from '../../../api/rapor.api';
import { sekolahApi } from '../../../api/academic/sekolah.api';
import { siswaApi, tahunPelajaranApi } from '../../../api/academic.api';
import { resolveBiodataEntryTahunPelajaran, type EntryTpCandidate } from './biodataEntryTpResolver';
import { getMyTenant, getTenantById } from '../../../api/tenants.api';
import { useAuthStore } from '../../../store/authStore';
import {
  DEFAULT_JABAR_LOGO_SVG,
  ensureCambriaFont,
  formatAlamatDuaBaris,
  formatAnakKe,
  formatIndoDate,
  PrintRaporBatchOptions,
  resolveCoverImageBase64,
  resolveJenjangLines,
} from './raporShared';
import { renderOfficialCoverRaporPage } from './renderCover';

/**
 * Render halaman profil sekolah setelah sampul rapor.
 */
export const renderOfficialSchoolProfilePage = (
  doc: jsPDF,
  sekolah: any,
  tenantInfo: any,
  fontFamily: string
) => {
  const pageWidth = 210;
  const schoolName = sekolah?.nama || tenantInfo?.name || '-';
  const schoolAddress = sekolah?.alamat || tenantInfo?.address || '-';
  const addressDetails = [
    sekolah?.kode_pos || tenantInfo?.kode_pos
      ? `Kode Pos ${sekolah?.kode_pos || tenantInfo?.kode_pos}`
      : '',
    sekolah?.telepon || tenantInfo?.phone
      ? `Telp. ${sekolah?.telepon || tenantInfo?.phone}`
      : '',
  ]
    .filter(Boolean)
    .join(', ');
  const rows: Array<[string, string]> = [
    ['Nama Sekolah', schoolName],
    ['NPSN', sekolah?.npsn || tenantInfo?.npsn || '-'],
    ['NIS/NSS/NDS', sekolah?.nss || sekolah?.kode_sekolah || tenantInfo?.nss || tenantInfo?.kode_sekolah || '-'],
    ['Alamat Sekolah', schoolAddress],
    ['Desa', sekolah?.kelurahan || '-'],
    ['Kecamatan', sekolah?.kecamatan || '-'],
    ['Kabupaten', sekolah?.kota || '-'],
    ['Provinsi', sekolah?.provinsi || '-'],
    ['Website', sekolah?.website || tenantInfo?.website || '-'],
    ['Email', sekolah?.email || tenantInfo?.email || '-'],
  ];
  const { jenjangLine1, jenjangLine2 } = resolveJenjangLines(sekolah, tenantInfo, {});

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text(jenjangLine1, pageWidth / 2, 24, { align: 'center' });
  doc.text(jenjangLine2, pageWidth / 2, 33, { align: 'center' });

  const labelX = 50;
  const colonX = 102;
  const valueX = 104;
  let currentY = 57;
  const rowGap = 12.5;

  rows.forEach(([label, value]) => {
    const isWebsite = label === 'Website' && value !== '-';
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(label, labelX, currentY);
    doc.text(':', colonX, currentY);

    if (isWebsite) {
      doc.setTextColor(0, 102, 204);
      doc.textWithLink(value, valueX, currentY, { url: value.startsWith('http') ? value : `https://${value}` });
      const websiteWidth = doc.getTextWidth(value);
      doc.setDrawColor(0, 102, 204);
      doc.setLineWidth(0.15);
      doc.line(valueX, currentY + 0.7, valueX + websiteWidth, currentY + 0.7);
    } else {
      const valueLines = doc.splitTextToSize(value, 90);
      doc.text(valueLines, valueX, currentY);
      currentY += Math.max(0, valueLines.length - 1) * 5;
    }

    if (label === 'Alamat Sekolah' && addressDetails) {
      currentY += 12.5;
      doc.text(addressDetails, valueX, currentY, { maxWidth: 90 });
    }
    currentY += rowGap;
  });
};

/**
 * 📇 Render Halaman Biodata Siswa 17 Butir Resmi
 */
export const renderOfficialBiodataPage = (
  doc: jsPDF,
  siswa: any,
  sekolah: any,
  tenantInfo: any,
  kota: string,
  fontFamily: string,
  settingsData?: any,
  photoBase64?: string | null
) => {
  const pageWidth = 210;

  // Header Title - Cambria 16 Bold
  const currentY = 15;
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(16);
  doc.setTextColor(0, 0, 0);
  doc.text('KETERANGAN TENTANG DIRI PESERTA DIDIK', pageWidth / 2, currentY, { align: 'center' });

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

  const identity = normalizeStudentIdentity(siswa);
  const hasWali = identity.namaWali !== '-';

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

  const jk = identity.jenisKelaminLabel;
  const ttl = identity.ttlFormatted;
  const tglMasuk = identity.tanggalMasuk || formatIndoDate(siswa.tanggal_masuk);

  const rawJenjangKey = String((sekolah as any)?.jenjang || 'SMK').trim().toUpperCase();
  const jenjangEntry =
    rawJenjangKey === 'SD' || rawJenjangKey === 'MI'
      ? { min: 1, roman: 'I' }
      : rawJenjangKey === 'SMP' || rawJenjangKey === 'MTS'
      ? { min: 7, roman: 'VII' }
      : { min: 10, roman: 'X' };
  const currentTingkatNum = Number(siswa.tingkat ?? siswa.Kelas?.tingkat ?? 0);
  const resolvedKelasAwal =
    siswa.kelas_awal ||
    siswa.KelasAwal?.nama_kelas ||
    (currentTingkatNum > jenjangEntry.min ? jenjangEntry.roman : identity.namaKelas);

  const tableBody: Array<[string, string, string, string]> = [
    ['1.', 'Nama Peserta Didik Lengkap', ':', identity.nama.toUpperCase()],
    ['2.', 'Nomor Induk Siswa / NISN', ':', `${identity.nis} / ${identity.nisn}`],
    ['3.', 'Tempat Tanggal Lahir', ':', ttl],
    ['4.', 'Jenis Kelamin', ':', jk],
    ['5.', 'Agama / Kepercayaan', ':', identity.agama],
    ['6.', 'Status dalam Keluarga', ':', siswa.status_dalam_keluarga || 'Anak Kandung'],
    ['7.', 'Anak ke', ':', formatAnakKe(siswa.anak_ke)],
    ['8.', 'Alamat Peserta Didik', ':', alamatSiswaDuaBaris],
    ['9.', 'Nomor Telepon Rumah', ':', siswa.no_telepon || siswa.no_hp || identity.kontakOrtu],
    ['10.', 'Sekolah Asal', ':', identity.sekolahAsal],
    ['11.', 'Diterima di sekolah ini', '', ''],
    ['', 'Di kelas', ':', resolvedKelasAwal],
    ['', 'Pada tanggal', ':', tglMasuk],
    ['12.', 'Nama Orang Tua', '', ''],
    ['', 'a. Ayah', ':', identity.namaAyah],
    ['', 'b. Ibu', ':', identity.namaIbu],
    ['13.', 'Alamat Orang Tua', ':', alamatOrtuDuaBaris],
    ['', 'Nomor Telepon Rumah', ':', siswa.no_telepon_ortu || identity.kontakOrtu],
    ['14.', 'Pekerjaan Orang Tua', '', ''],
    ['', 'a. Ayah', ':', identity.pekerjaanAyah],
    ['', 'b. Ibu', ':', identity.pekerjaanIbu],
    ['15.', 'Nama Wali Peserta Didik', ':', identity.namaWali],
    ['16.', 'Alamat Wali Peserta Didik', ':', alamatWaliDuaBaris],
    ['', 'Nomor Telepon Rumah', ':', hasWali ? (siswa.no_telepon_wali || identity.noHpWali || '-') : '-'],
    ['17.', 'Pekerjaan Wali Peserta Didik', ':', hasWali ? identity.pekerjaanWali : '-'],
  ];

  autoTable(doc, {
    startY: currentY + 5,
    margin: { left: 16, right: 16, bottom: 5 },
    body: tableBody,
    theme: 'plain',
    styles: {
      font: fontFamily,
      fontSize: 12,
      cellPadding: { top: 1.8, bottom: 1.8, left: 0.8, right: 0.8 },
      textColor: [0, 0, 0],
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'left' },
      1: { cellWidth: 69, halign: 'left' },
      2: { cellWidth: 4, halign: 'center' },
      3: { cellWidth: 97, halign: 'left' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 0 && data.column.index === 3) {
        data.cell.styles.fontStyle = 'bold';
      }
      // Indent sub-item label (Di kelas, Pada tanggal, a. Ayah, b. Ibu, Nomor Telepon Rumah) agar True WYSIWYG dengan Modal
      if (data.section === 'body' && data.column.index === 1) {
        const noCol = tableBody[data.row.index]?.[0];
        if (noCol === '') {
          data.cell.styles.cellPadding = { top: 1.8, bottom: 1.8, left: 5, right: 0.8 };
        }
      }
    },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 240;
  const photoY = Math.min(finalY + 4, 252);

  // Kotak Pas Foto 3x4 (Centered in left half, matching Gambar 2)
  const photoX = 62;
  const photoW = 28;
  const photoH = 36;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(photoX, photoY, photoW, photoH);

  let photoRendered = false;
  if (photoBase64) {
    try {
      doc.addImage(photoBase64, 'JPEG', photoX + 0.3, photoY + 0.3, photoW - 0.6, photoH - 0.6);
      photoRendered = true;
    } catch (e) {
      console.warn('[renderOfficialBiodataPage] Gagal menyematkan foto siswa ke PDF:', e);
    }
  }

  if (!photoRendered) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text('Pas Foto', photoX + photoW / 2, photoY + 16, { align: 'center' });
    doc.text('3x4', photoX + photoW / 2, photoY + 22, { align: 'center' });
  }

  // Tanda Tangan Kepala Sekolah (Right, matching Gambar 2)
  const rightX = 125;
  const kepalaSekolahNama =
    settingsData?.kepsek_nama ||
    sekolah?.kepala_sekolah ||
    tenantInfo?.kepala_sekolah ||
    'Kepala Sekolah';

  const rawKepsekNip =
    settingsData?.kepsek_nip ||
    sekolah?.nip_kepala_sekolah ||
    tenantInfo?.nip_kepala_sekolah ||
    '-';
  const cleanKepsekNip = rawKepsekNip ? String(rawKepsekNip).replace(/^NIP\.?\s*/i, '').trim() : '-';

  const rawTanggalRapor =
    settingsData?.tanggal_rapor_ganjil ||
    settingsData?.tanggal_rapor ||
    settingsData?.tanggal_rapor_genap;

  const titimangsaDate = rawTanggalRapor
    ? formatIndoDate(rawTanggalRapor)
    : formatIndoDate(new Date());

  const effectiveKota = settingsData?.tempat_terbit || kota || 'Purwakarta';
  const titimangsa = `${effectiveKota}, ${titimangsaDate}`;

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(titimangsa, rightX, photoY + 5);
  doc.text('Kepala Sekolah', rightX, photoY + 10);

  // Nama Kepala Sekolah (Bold with Underline)
  doc.setFont(fontFamily, 'bold');
  doc.text(kepalaSekolahNama, rightX, photoY + 30);
  const kepsekWidth = doc.getTextWidth(kepalaSekolahNama);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.line(rightX, photoY + 30.8, rightX + kepsekWidth, photoY + 30.8);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  doc.text(`NIP. ${cleanKepsekNip}`, rightX, photoY + 35);
};

/**
 * 📋 2. Generate Biodata Siswa 17 Butir PDF (Client-side jsPDF)
 */
export const generateBiodataSiswaPdf = async (options: {
  siswaId: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  settingsTahunPelajaranId?: string;
  includePhoto?: boolean;
}): Promise<{ blobUrl: string; filename: string }> => {
  const { siswaId, tahunPelajaranId = '', semesterId = '', settingsTahunPelajaranId } = options;
  const effectiveIncludePhoto =
    options.includePhoto !== undefined
      ? options.includePhoto
      : typeof window !== 'undefined'
      ? window.localStorage.getItem('absenta_biodata_include_photo') !== 'false'
      : true;

  const [raporRes, siswaRes, sekolahRes, tenantRes, tpListRes] = await Promise.allSettled([
    raporApi.getRaporDetail({ siswa_id: siswaId, tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId }),
    siswaApi.getById(siswaId),
    sekolahApi.getProfile(),
    getMyTenant().catch(() => null),
    tahunPelajaranApi.getAll({ limit: 100 }).catch(() => null),
  ]);

  const raporRaw = raporRes.status === 'fulfilled' ? (raporRes.value?.data || raporRes.value) : null;
  const siswaDirect = siswaRes.status === 'fulfilled' ? (siswaRes.value?.data || siswaRes.value) : null;
  const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
  const tpRaw = tpListRes.status === 'fulfilled' ? (tpListRes.value?.data || []) : [];
  const tpList: EntryTpCandidate[] = Array.isArray(tpRaw) ? tpRaw : [];

  const siswaMerged = {
    ...(raporRaw?.siswa || {}),
    ...(siswaDirect || {}),
  };

  const entryTp = resolveBiodataEntryTahunPelajaran({
    siswa: siswaMerged,
    tpList,
    fallbackTpId: tahunPelajaranId,
    explicitSettingsTpId: settingsTahunPelajaranId,
  });

  const resolvedSettingsTpId = entryTp.tpId || tahunPelajaranId;
  const resolvedSettingsSemId =
    resolvedSettingsTpId && resolvedSettingsTpId !== tahunPelajaranId ? undefined : semesterId;

  const settingsRes = await raporApi
    .getRaporSettings({
      tahun_pelajaran_id: resolvedSettingsTpId || undefined,
      semester_id: resolvedSettingsSemId || undefined,
    })
    .catch(() => null);
  const settingsData = (settingsRes as any)?.data || settingsRes || null;

  const currentUser = useAuthStore.getState().user;
  const tenantId = (siswaDirect as any)?.tenant_id || currentUser?.tenant_id;

  let tenantData = tenantRes.status === 'fulfilled' ? ((tenantRes.value as any)?.data || tenantRes.value) : null;
  if ((!tenantData?.logo_url && !tenantData?.logo_daerah_url) && tenantId) {
    try {
      const resById = await getTenantById(tenantId);
      if (resById?.data) {
        tenantData = { ...(tenantData || {}), ...resById.data };
      }
    } catch {}
  }

  const tenantInfo = {
    ...((currentUser as any)?.tenant || {}),
    ...(tenantData || {}),
  };

  const siswa = {
    ...(raporRaw?.siswa || {}),
    ...(siswaDirect || {}),
    ...(raporRaw?.siswa?.kelas_awal ? { kelas_awal: raporRaw.siswa.kelas_awal } : {}),
  };
  const kota = sekolah?.kota || tenantInfo?.city || 'Purwakarta';

  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  const fontFamily = await ensureCambriaFont(doc);

  // ── HALAMAN 1: COVER / SAMPUL RESMI RAPOR (MERGER KE BIODATA) ──
  const { jenjangLine1, jenjangLine2 } = resolveJenjangLines(sekolah, tenantInfo, siswa);

  const logoDaerahUrl = tenantInfo?.logo_daerah_url || (sekolah as any)?.logo_daerah_url || (sekolah as any)?.logo_daerah || DEFAULT_JABAR_LOGO_SVG;
  const logoSekolahUrl = tenantInfo?.logo_url || sekolah?.logo_url || null;

  const identity = normalizeStudentIdentity(siswa);
  const photoUrl = effectiveIncludePhoto && identity.hasFoto ? resolveProfilePhotoUrl(identity.fotoUrl) : null;

  const [topLogoBase64, midLogoBase64, photoBase64] = await Promise.all([
    resolveCoverImageBase64(logoDaerahUrl),
    resolveCoverImageBase64(logoSekolahUrl),
    photoUrl ? resolveCoverImageBase64(photoUrl) : Promise.resolve(null),
  ]);

  const namaSiswa = (siswa.nama_siswa || siswa.nama || siswaDirect?.nama_siswa || siswaDirect?.nama || '-').toUpperCase();
  const nis = siswa.nis || siswaDirect?.nis || '-';
  const nisn = siswa.nisn || siswaDirect?.nisn || '-';

  renderOfficialCoverRaporPage(doc, {
    namaSiswa,
    nis,
    nisn,
    jenjangLine1,
    jenjangLine2,
    topLogoBase64,
    midLogoBase64,
    fontFamily,
  });

  // ── HALAMAN 2: PROFIL SEKOLAH ──
  doc.addPage();
  renderOfficialSchoolProfilePage(doc, sekolah, tenantInfo, fontFamily);

  // ── HALAMAN 3: BIODATA SISWA 17 BUTIR RESMI ──
  doc.addPage();
  renderOfficialBiodataPage(doc, siswa, sekolah, tenantInfo, kota, fontFamily, settingsData, photoBase64);

  const filename = `Biodata_Siswa_${namaSiswa.replace(/\s+/g, '_')}.pdf`;
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, filename };
};

/**
 * 📇 Cetak Massal Biodata & Cover Rapor Sekelas dalam 1 Berkas PDF Gabungan
 */
export const generateBiodataKelasBatchPdf = async (
  options: PrintRaporBatchOptions & { includePhoto?: boolean; settingsTahunPelajaranId?: string }
): Promise<{ blobUrl: string; filename: string }> => {
  const { students, tahunPelajaranId, semesterId, settingsTahunPelajaranId, kelasNama = 'Sekelas', onProgress } = options;
  const effectiveIncludePhoto =
    options.includePhoto !== undefined
      ? options.includePhoto
      : typeof window !== 'undefined'
      ? window.localStorage.getItem('absenta_biodata_include_photo') !== 'false'
      : true;
  if (!students || students.length === 0) {
    throw new Error('Tidak ada data siswa untuk dicetak.');
  }

  // Preload sekolah, tenant info, daftar TP & cache settings per TP masuk siswa
  const [sekolahRes, tenantRes, tpListRes] = await Promise.allSettled([
    sekolahApi.getProfile(),
    getMyTenant().catch(() => null),
    tahunPelajaranApi.getAll({ limit: 100 }).catch(() => null),
  ]);
  const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
  const tpRaw = tpListRes.status === 'fulfilled' ? (tpListRes.value?.data || []) : [];
  const tpList: EntryTpCandidate[] = Array.isArray(tpRaw) ? tpRaw : [];
  const settingsByTpCache = new Map<string, any>();

  const getBiodataSettingsForStudent = async (siswaObj: any) => {
    const entryTp = resolveBiodataEntryTahunPelajaran({
      siswa: siswaObj,
      tpList,
      fallbackTpId: tahunPelajaranId,
      explicitSettingsTpId: settingsTahunPelajaranId,
    });
    const targetTpId = entryTp.tpId || tahunPelajaranId || '__default__';
    if (settingsByTpCache.has(targetTpId)) {
      return settingsByTpCache.get(targetTpId);
    }
    const semForTp =
      entryTp.tpId && entryTp.tpId !== tahunPelajaranId ? undefined : semesterId;
    const res = await raporApi
      .getRaporSettings({
        tahun_pelajaran_id: entryTp.tpId || undefined,
        semester_id: semForTp || undefined,
      })
      .catch(() => null);
    const data = (res as any)?.data || res || null;
    settingsByTpCache.set(targetTpId, data);
    return data;
  };
  const currentUser = useAuthStore.getState().user;
  let tenantData = tenantRes.status === 'fulfilled' ? ((tenantRes.value as any)?.data || tenantRes.value) : null;
  if ((!tenantData?.logo_url && !tenantData?.logo_daerah_url) && currentUser?.tenant_id) {
    try {
      const resById = await getTenantById(currentUser.tenant_id);
      if (resById?.data) tenantData = { ...(tenantData || {}), ...resById.data };
    } catch {}
  }
  const tenantInfo = {
    ...((currentUser as any)?.tenant || {}),
    ...(tenantData || {}),
  };
  const kota = sekolah?.kota || tenantInfo?.city || 'Purwakarta';

  // Preload and cache logos base64 ONCE
  const logoDaerahUrl = tenantInfo?.logo_daerah_url || (sekolah as any)?.logo_daerah_url || (sekolah as any)?.logo_daerah || DEFAULT_JABAR_LOGO_SVG;
  const logoSekolahUrl = tenantInfo?.logo_url || sekolah?.logo_url || null;
  const [topLogoBase64, midLogoBase64] = await Promise.all([
    resolveCoverImageBase64(logoDaerahUrl),
    resolveCoverImageBase64(logoSekolahUrl),
  ]);

  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  const fontFamily = await ensureCambriaFont(doc);
  let renderedCount = 0;
  let lastError: any = null;

  for (let i = 0; i < students.length; i++) {
    const student = students[i];
    onProgress?.(i + 1, students.length, student.nama_siswa || 'Siswa');

    try {
      const [raporRes, siswaRes] = await Promise.allSettled([
        raporApi.getRaporDetail({ siswa_id: student.id, tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId }),
        siswaApi.getById(student.id),
      ]);
      const raporRaw = raporRes.status === 'fulfilled' ? (raporRes.value?.data || raporRes.value) : null;
      const siswaDirect = siswaRes.status === 'fulfilled' ? (siswaRes.value?.data || siswaRes.value) : null;
      const siswa = {
        ...student,
        ...(raporRaw?.siswa || {}),
        ...(siswaDirect || {}),
        ...(raporRaw?.siswa?.kelas_awal ? { kelas_awal: raporRaw.siswa.kelas_awal } : {}),
      };

      const { jenjangLine1, jenjangLine2 } = resolveJenjangLines(sekolah, tenantInfo, siswa);
      const namaSiswa = (siswa.nama_siswa || siswa.nama || '-').toUpperCase();
      const nis = siswa.nis || '-';
      const nisn = siswa.nisn || '-';

      if (renderedCount > 0) {
        doc.addPage();
      }
      // Halaman 1: Cover
      renderOfficialCoverRaporPage(doc, {
        namaSiswa,
        nis,
        nisn,
        jenjangLine1,
        jenjangLine2,
        topLogoBase64,
        midLogoBase64,
        fontFamily,
      });

      // Halaman 2: Profil sekolah
      doc.addPage();
      renderOfficialSchoolProfilePage(doc, sekolah, tenantInfo, fontFamily);

      const identity = normalizeStudentIdentity(siswa);
      const photoUrl = effectiveIncludePhoto && identity.hasFoto ? resolveProfilePhotoUrl(identity.fotoUrl) : null;
      const photoBase64 = photoUrl ? await resolveCoverImageBase64(photoUrl) : null;

      // Halaman 3: Biodata (gunakan Setting Rapor TP masuk siswa)
      const studentBiodataSettings = await getBiodataSettingsForStudent(siswa);
      doc.addPage();
      renderOfficialBiodataPage(doc, siswa, sekolah, tenantInfo, kota, fontFamily, studentBiodataSettings, photoBase64);
      renderedCount++;
    } catch (err: any) {
      console.warn(`Gagal memuat biodata untuk ${student.nama_siswa}:`, err);
      lastError = err;
    }
  }

  if (renderedCount === 0) {
    throw new Error(lastError?.message || 'Gagal memproses pembuatan PDF batch biodata.');
  }

  const filename = `Biodata_Cover_Sekelas_${kelasNama.replace(/\s+/g, '_')}.pdf`;
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, filename };
};
