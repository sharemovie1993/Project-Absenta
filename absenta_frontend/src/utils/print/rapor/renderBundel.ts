import { jsPDF } from 'jspdf';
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
  PrintRaporBatchOptions,
  resolveCoverImageBase64,
  resolveJenjangLines,
} from './raporShared';
import { renderOfficialCoverRaporPage } from './renderCover';
import { renderOfficialBiodataPage, renderOfficialSchoolProfilePage } from './renderBiodata';
import { renderStudentRaporPages } from './renderRaporCk';

/**
 * 📦 Cetak Massal Bundel Lengkap Rapor Sekelas (Cover + Biodata + Rapor Semester CK1/CK2)
 */
export const generateBundelRaporKelasBatchPdf = async (options: PrintRaporBatchOptions): Promise<{ blobUrl: string; filename: string }> => {
  const { students, tahunPelajaranId, semesterId, tahunPelajaranNama = '', semesterNama = '', kelasNama = 'Sekelas', onProgress } = options;
  if (!students || students.length === 0) {
    throw new Error('Tidak ada data siswa untuk dicetak.');
  }

  // Preload settings, profile, tenant, daftar TP, logos & font ONCE
  const [sekolahRes, tenantRes, settingsRes, tpListRes] = await Promise.allSettled([
    sekolahApi.getProfile(),
    getMyTenant().catch(() => null),
    raporApi.getRaporSettings({ tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId }),
    tahunPelajaranApi.getAll({ limit: 100 }).catch(() => null),
  ]);
  const tpRaw = tpListRes.status === 'fulfilled' ? (tpListRes.value?.data || []) : [];
  const tpList: EntryTpCandidate[] = Array.isArray(tpRaw) ? tpRaw : [];
  const biodataSettingsCache = new Map<string, any>();
  const sekolah = sekolahRes.status === 'fulfilled' ? (sekolahRes.value?.data || sekolahRes.value) : null;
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
  const raporSettings = settingsRes.status === 'fulfilled' ? (settingsRes.value?.data || settingsRes.value) : null;
  const kota = sekolah?.kota || tenantInfo?.city || 'Purwakarta';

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
      const data = raporRes.status === 'fulfilled' ? (raporRes.value?.data?.data || raporRes.value?.data || raporRes.value) : null;
      const siswaDirect = siswaRes.status === 'fulfilled' ? (siswaRes.value?.data || siswaRes.value) : null;
      const siswa = {
        ...student,
        ...(data?.siswa || {}),
        ...(siswaDirect || {}),
        ...(data?.siswa?.kelas_awal ? { kelas_awal: data.siswa.kelas_awal } : {}),
      };

      const { jenjangLine1, jenjangLine2 } = resolveJenjangLines(sekolah, tenantInfo, siswa);
      const namaSiswa = (siswa.nama_siswa || siswa.nama || '-').toUpperCase();
      const nis = siswa.nis || '-';
      const nisn = siswa.nisn || '-';

      // 1. Cover
      if (renderedCount > 0) doc.addPage();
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

      // 2. Profil sekolah
      doc.addPage();
      renderOfficialSchoolProfilePage(doc, sekolah, tenantInfo, fontFamily);

      // 3. Biodata
      const identity = normalizeStudentIdentity(siswa);
      const photoUrl = identity.hasFoto ? resolveProfilePhotoUrl(identity.fotoUrl) : null;
      const photoBase64 = photoUrl ? await resolveCoverImageBase64(photoUrl) : null;

      const entryTp = resolveBiodataEntryTahunPelajaran({
        siswa,
        tpList,
        fallbackTpId: tahunPelajaranId,
      });
      const targetBiodataTpId = entryTp.tpId || tahunPelajaranId || '__default__';
      let biodataSettings = raporSettings;
      if (entryTp.tpId && entryTp.tpId !== tahunPelajaranId) {
        if (biodataSettingsCache.has(targetBiodataTpId)) {
          biodataSettings = biodataSettingsCache.get(targetBiodataTpId);
        } else {
          const entrySettingsRes = await raporApi
            .getRaporSettings({ tahun_pelajaran_id: entryTp.tpId })
            .catch(() => null);
          biodataSettings = (entrySettingsRes as any)?.data || entrySettingsRes || raporSettings;
          biodataSettingsCache.set(targetBiodataTpId, biodataSettings);
        }
      }

      doc.addPage();
      renderOfficialBiodataPage(doc, siswa, sekolah, tenantInfo, kota, fontFamily, biodataSettings, photoBase64);

      // 4. Rapor Semester (CK1-CK2)
      if (data) {
        renderStudentRaporPages(doc, data, sekolah, tenantInfo, tahunPelajaranNama, semesterNama, false, raporSettings, 'Helvetica');
      }

      renderedCount++;
    } catch (err: any) {
      console.warn(`Gagal memuat bundel rapor untuk ${student.nama_siswa}:`, err);
      lastError = err;
    }
  }

  if (renderedCount === 0) {
    throw new Error(lastError?.message || 'Gagal memproses pembuatan PDF bundel sekelas.');
  }

  const filename = `Bundel_Rapor_Sekelas_${kelasNama.replace(/\s+/g, '_')}_${semesterNama || 'Semester'}.pdf`;
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, filename };
};
