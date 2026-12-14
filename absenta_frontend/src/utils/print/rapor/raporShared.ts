import { jsPDF } from 'jspdf';
import { getBase64ImageFromUrl } from '../../cooperative/coopDocUtils';

export interface PrintRaporOptions {
  siswaId: string;
  tahunPelajaranId: string;
  semesterId: string;
  tahunPelajaranNama?: string;
  semesterNama?: string;
  tenantId?: string;
  kelasId?: string;
  walasNama?: string;
  walasNip?: string;
  kepalaSekolahNama?: string;
  kepalaSekolahNip?: string;
}

export interface PrintRaporBatchOptions {
  students: any[];
  tahunPelajaranId: string;
  semesterId: string;
  tahunPelajaranNama?: string;
  semesterNama?: string;
  kelasNama?: string;
  kelasId?: string;
  walasNama?: string;
  walasNip?: string;
  kepalaSekolahNama?: string;
  kepalaSekolahNip?: string;
  onProgress?: (current: number, total: number, studentName: string) => void;
}

/**
 * Standar Urutan Mata Pelajaran e-Rapor Kemendikbudristek (Multi-Jenjang: SD, SMP, SMA, SMK)
 */
export const getMapelCanonicalPriority = (
  mapelName: string,
  kelompok: string,
  jenjang: 'SD' | 'SMP' | 'SMA' | 'SMK',
  urutanDb?: number
): number => {
  if (typeof urutanDb === 'number' && urutanDb > 0 && urutanDb < 900) {
    return urutanDb;
  }

  const name = (mapelName || '').toLowerCase().trim();
  const grp = (kelompok || '').toLowerCase().trim();

  // 1. KELOMPOK MATA PELAJARAN UMUM
  if (grp.includes('umum')) {
    if (name.includes('agama') || name.includes('budi pekerti') || name.includes('pai') || name.includes('pak')) return 10;
    if (name.includes('pancasila') || name.includes('ppkn') || name.includes('kewarganegaraan')) return 20;
    if (name.includes('bahasa indonesia') || name === 'indonesia') return 30;

    if (jenjang === 'SMK') {
      if (name.includes('jasmani') || name.includes('olahraga') || name.includes('pjok') || name.includes('penjas')) return 40;
      if (name.includes('sejarah')) return 50;
      if (name.includes('seni') || name.includes('budaya') || name.includes('prakarya')) return 60;
      if (name.includes('matematika')) return 70;
      if (name.includes('inggris')) return 80;
    } else if (jenjang === 'SD') {
      if (name.includes('matematika')) return 40;
      if (name.includes('ipas') || (name.includes('alam') && name.includes('sosial'))) return 50;
      if (name.includes('jasmani') || name.includes('olahraga') || name.includes('pjok')) return 60;
      if (name.includes('seni') || name.includes('budaya') || name.includes('prakarya')) return 70;
      if (name.includes('inggris')) return 80;
    } else if (jenjang === 'SMP') {
      if (name.includes('matematika')) return 40;
      if (name.includes('ipa') || name.includes('alam')) return 50;
      if (name.includes('ips') || name.includes('sosial')) return 60;
      if (name.includes('inggris')) return 70;
      if (name.includes('jasmani') || name.includes('olahraga') || name.includes('pjok')) return 80;
      if (name.includes('informatika')) return 90;
      if (name.includes('seni') || name.includes('prakarya')) return 100;
    } else if (jenjang === 'SMA') {
      if (name.includes('matematika')) return 40;
      if (name.includes('inggris')) return 50;
      if (name.includes('jasmani') || name.includes('olahraga') || name.includes('pjok')) return 60;
      if (name.includes('sejarah')) return 70;
      if (name.includes('seni') || name.includes('budaya') || name.includes('prakarya')) return 80;
    }
    return 100;
  }

  // 2. KELOMPOK KEJURUAN / PEMINATAN
  const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);
  if (grp.includes('kejuruan') || grp.includes('peminatan')) {
    if (name.includes('matematika')) return 110;
    if (name.includes('inggris')) return 120;
    if (name.includes('informatika')) return 130;
    if (name.includes('ipas') || (name.includes('alam') && name.includes('sosial'))) return 140;
    if (name.includes('dasar') || hasWord(name, 'ddpk') || hasWord(name, 'dptm') || hasWord(name, 'pdtm') || hasWord(name, 'gtm')) return 150;
    if (hasWord(name, 'pkk') || name.includes('kewirausahaan') || name.includes('kreatif')) return 170;
    if (name.includes('konsentrasi') || hasWord(name, 'kk') || name.includes('program') || name.includes('pemesinan') || name.includes('otomotif') || name.includes('listrik') || name.includes('las') || name.includes('bangunan')) return 160;
    if (hasWord(name, 'pkl') || name.includes('praktik kerja') || name.includes('lapangan')) return 180;
    return 190;
  }

  // 3. MATA PELAJARAN PILIHAN
  if (grp.includes('pilihan')) {
    if (name.includes('koding') || name.includes('kecerdasan') || hasWord(name, 'ai') || name.includes('robotika')) return 210;
    if (hasWord(name, 'mpp') || name.includes('pilihan')) return 220;
    return 250;
  }

  // 4. MUATAN LOKAL
  if (grp.includes('muatan lokal') || grp.includes('mulok') || grp.includes('lokal')) {
    if (name.includes('sunda') || name.includes('jawa') || name.includes('madura') || name.includes('bali') || name.includes('daerah')) return 310;
    if (name.includes('lingkungan') || name.includes('plh')) return 320;
    return 350;
  }

  return 999;
};

/**
 * Helper Format Tanggal Bahasa Indonesia
 */
export const formatIndoDate = (dateVal?: string | Date | null): string => {
  if (!dateVal) return '-';
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch {
    return String(dateVal);
  }
};

export const DEFAULT_JABAR_LOGO_SVG = "data:image/svg+xml;utf8," + encodeURIComponent(
  `<svg viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg"><path d="M50 5 C75 5, 92 18, 92 48 C92 82, 68 108, 50 115 C32 108, 8 82, 8 48 C8 18, 25 5, 50 5 Z" fill="#057835" stroke="#FFD700" stroke-width="4"/><path d="M50 18 C52 24, 55 35, 50 50 C46 38, 48 24, 50 18 Z" fill="#FFD700" stroke="#B8860B" stroke-width="1.5"/><circle cx="50" cy="30" r="3" fill="#FFFFFF"/><path d="M30 45 C30 25, 45 20, 50 20 C55 20, 70 25, 70 45 C70 65, 55 75, 50 75 C45 75, 30 65, 30 45 Z" stroke="#FFD700" stroke-width="2" stroke-dasharray="3,3" fill="none"/><path d="M20 78 C30 92, 42 98, 50 100 C58 98, 70 92, 80 78 Z" fill="#002D62"/><rect x="28" y="80" width="8" height="6" fill="#FFFFFF"/><rect x="44" y="80" width="8" height="6" fill="#FFFFFF"/><rect x="60" y="80" width="8" height="6" fill="#FFFFFF"/><rect x="36" y="86" width="8" height="6" fill="#FFFFFF"/><rect x="52" y="86" width="8" height="6" fill="#FFFFFF"/><path d="M15 102 C30 112, 70 112, 85 102 C80 115, 20 115, 15 102 Z" fill="#FFD700" stroke="#B8860B" stroke-width="1"/></svg>`
);

export const downscaleCanvasImage = (img: HTMLImageElement, maxDim = 500): string | null => {
  try {
    const naturalW = img.naturalWidth || img.width || 200;
    const naturalH = img.naturalHeight || img.height || 200;
    let targetW = naturalW;
    let targetH = naturalH;
    if (targetW > maxDim || targetH > maxDim) {
      if (targetW >= targetH) {
        targetH = Math.max(1, Math.round((targetH * maxDim) / targetW));
        targetW = maxDim;
      } else {
        targetW = Math.max(1, Math.round((targetW * maxDim) / targetH));
        targetH = maxDim;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/png');
  } catch (err) {
    console.warn('Image downscaling failed:', err);
    return null;
  }
};

export const resolveCoverImageBase64 = async (url: string | null | undefined): Promise<string | null> => {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();

  // If already base64 data URL
  if (trimmed.startsWith('data:image/png') || trimmed.startsWith('data:image/jpeg') || trimmed.startsWith('data:image/webp')) {
    if (trimmed.length < 100000) {
      return trimmed;
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scaled = downscaleCanvasImage(img, 500);
        resolve(scaled || trimmed);
      };
      img.onerror = () => resolve(trimmed);
      img.src = trimmed;
    });
  }

  // Handle SVG data URI by rendering to canvas PNG
  if (trimmed.startsWith('data:image/svg+xml')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scaled = downscaleCanvasImage(img, 500);
        resolve(scaled);
      };
      img.onerror = () => resolve(null);
      img.src = trimmed;
    });
  }

  // 1. Direct browser image loading via canvas (handles relative /api/uploads/..., CORS, and absolute URLs)
  const fromCanvas = await new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scaled = downscaleCanvasImage(img, 500);
      resolve(scaled);
    };
    img.onerror = () => resolve(null);
    img.src = trimmed;
  });

  if (fromCanvas) return fromCanvas;

  // 2. Fallback via getBase64ImageFromUrl
  const rawBase64 = await getBase64ImageFromUrl(trimmed).catch(() => null);
  if (rawBase64 && rawBase64.length > 100000) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scaled = downscaleCanvasImage(img, 500);
        resolve(scaled || rawBase64);
      };
      img.onerror = () => resolve(rawBase64);
      img.src = rawBase64;
    });
  }
  return rawBase64;
};

let cachedCambriaRegular: string | null = null;
let cachedCambriaBold: string | null = null;

const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  const chunkSize = 8192;
  let binary = '';
  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, len));
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return window.btoa(binary);
};

export const ensureCambriaFont = async (doc: jsPDF): Promise<string> => {
  try {
    if (!cachedCambriaRegular || !cachedCambriaBold) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/cambria.ttf'),
        fetch('/fonts/cambria-bold.ttf'),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        cachedCambriaRegular = arrayBufferToBase64(regBuf);
        cachedCambriaBold = arrayBufferToBase64(boldBuf);
      }
    }
    if (cachedCambriaRegular && cachedCambriaBold) {
      if (!doc.existsFileInVFS('Cambria.ttf')) {
        doc.addFileToVFS('Cambria.ttf', cachedCambriaRegular);
        doc.addFont('Cambria.ttf', 'Cambria', 'normal');
      }
      if (!doc.existsFileInVFS('Cambria-Bold.ttf')) {
        doc.addFileToVFS('Cambria-Bold.ttf', cachedCambriaBold);
        doc.addFont('Cambria-Bold.ttf', 'Cambria', 'bold');
      }
      return 'Cambria';
    }
  } catch (err) {
    console.warn('Fallback font rapor:', err);
  }
  return 'Times';
};

export const resolveJenjangLines = (
  sekolah: any,
  tenantInfo: any,
  siswa: any,
  jenjangOverride?: string
) => {
  const tingkatNum = Number(siswa?.tingkat || 10);
  const jenjangRaw = String(
    jenjangOverride || tenantInfo?.jenjang || sekolah?.jenjang || siswa?.jenjang || ''
  ).toUpperCase();
  let jenjangLine1 = 'SEKOLAH MENENGAH KEJURUAN';
  let jenjangLine2 = '(SMK)';
  if (/^(SD|MI)(\b|$)/.test(jenjangRaw) || (!jenjangRaw && tingkatNum >= 1 && tingkatNum <= 6)) {
    jenjangLine1 = 'SEKOLAH DASAR';
    jenjangLine2 = '(SD)';
  } else if (/^(SMP|MTS)(\b|$)/.test(jenjangRaw) || (!jenjangRaw && tingkatNum >= 7 && tingkatNum <= 9)) {
    jenjangLine1 = 'SEKOLAH MENENGAH PERTAMA';
    jenjangLine2 = '(SMP)';
  } else if (/^(SMA|MA)(\b|$)/.test(jenjangRaw)) {
    jenjangLine1 = 'SEKOLAH MENENGAH ATAS';
    jenjangLine2 = '(SMA)';
  } else if (/^MAK(\b|$)/.test(jenjangRaw)) {
    jenjangLine1 = 'MADRASAH ALIYAH KEJURUAN';
    jenjangLine2 = '(MAK)';
  }
  return { jenjangLine1, jenjangLine2 };
};

export const formatAlamatDuaBaris = (
  rawAlamat?: string,
  _dusun?: string, // Sengaja tidak disertakan di dokumen Rapor sesuai standar format sekolah
  rt?: string,
  rw?: string,
  kelurahan?: string,
  kecamatan?: string,
  kabupaten?: string,
  provinsi?: string
): string => {
  const cleanStr = (v?: string) => (v || '').trim().replace(/\s+/g, ' ');
  const alamat = cleanStr(rawAlamat);

  // Jika rawAlamat sudah berisi alamat lengkap (termasuk Kec / Kab), pisahkan rapi menjadi 2 baris
  if (alamat && (/\b(?:kec\.?|kecamatan)\b/i.test(alamat) || /\b(?:kab\.?|kabupaten)\b/i.test(alamat))) {
    const splitMatch = alamat.split(/(?=\b(?:Desa\/Kel\.?|Desa|Kel\.?|Kelurahan|Kec\.?|Kecamatan)\b)/i);
    if (splitMatch.length >= 2) {
      const l1 = splitMatch[0].trim().replace(/,\s*$/, '');
      const l2 = splitMatch.slice(1).join('').trim().replace(/^,\s*/, '');
      return l1 && l2 ? `${l1}\n${l2}` : alamat;
    }
    return alamat;
  }

  const rtClean = cleanStr(rt);
  const rwClean = cleanStr(rw);
  const kelClean = cleanStr(kelurahan);
  const kecClean = cleanStr(kecamatan);
  const kabClean = cleanStr(kabupaten);

  const alamatLower = alamat.toLowerCase();
  const kelBase = kelClean.replace(/^(desa\/kel\.?|desa|kel\.?|kelurahan)\s+/i, '').trim();
  const kecBase = kecClean.replace(/^kec(amatan)?\.?\s*/i, '').trim();
  const kabBase = kabClean.replace(/^(kota|kab\.?|kabupaten)\s+/i, '').trim();

  const provClean = cleanStr(provinsi);
  const provBase = provClean.replace(/^(prov\.?|provinsi)\s+/i, '').trim();

  const alreadyHasRtRw = Boolean(alamat && /\bRT\.?\s*\d/i.test(alamat));
  const alreadyHasKel = Boolean(kelBase && alamatLower.includes(kelBase.toLowerCase()));
  const alreadyHasKec = Boolean(kecBase && alamatLower.includes(kecBase.toLowerCase()));
  const alreadyHasKab = Boolean(kabBase && alamatLower.includes(kabBase.toLowerCase()));
  const alreadyHasProv = Boolean(provBase && alamatLower.includes(provBase.toLowerCase()));

  // Jika rawAlamat sudah memuat wilayah lengkap (misal dari tombol "Sama Dengan Siswa" tanpa prefiks Kec./Kab.),
  // jangan tempel ulang RT/RW/Desa/Kec/Kab; cukup rapikan menjadi 2 baris.
  if (alamat && ((alreadyHasKel && (alreadyHasKec || alreadyHasKab)) || (alreadyHasKec && alreadyHasKab))) {
    if (alamat.length > 48 && alamat.includes(', ')) {
      const parts = alamat.split(', ');
      const half = Math.ceil(parts.length / 2);
      return `${parts.slice(0, half).join(', ')}\n${parts.slice(half).join(', ')}`;
    }
    return alamat;
  }

  const rtRwFormatted =
    !alreadyHasRtRw && (rtClean || rwClean)
      ? rtClean && rwClean
        ? `RT ${rtClean} / RW ${rwClean}`
        : rtClean
        ? `RT ${rtClean}`
        : `RW ${rwClean}`
      : '';

  const kelFormatted =
    !alreadyHasKel && kelBase
      ? `Des. ${kelBase}`
      : '';

  const kecFormatted =
    !alreadyHasKec && kecBase
      ? `Kec. ${kecBase}`
      : '';

  const kabFormatted =
    !alreadyHasKab && kabClean
      ? /^(kota|kab\.?|kabupaten)\b/i.test(kabClean)
        ? kabClean.replace(/^kabupaten\s+/i, 'Kab. ')
        : `Kab. ${kabClean}`
      : '';

  // Kabupaten ke Provinsi dirapatkan dengan pemisah " - " tanpa awalan "Prov."
  const provFormatted = !alreadyHasProv && provBase ? provBase : '';
  const kabProvFormatted = [kabFormatted, provFormatted].filter(Boolean).join(' - ');

  const p1 = [alamat, rtRwFormatted].filter(Boolean);
  const p2 = [kelFormatted, kecFormatted, kabProvFormatted].filter(Boolean);

  const l1 = p1.join(', ');
  const l2 = p2.join(', ');

  if (l1 && l2) return `${l1}\n${l2}`;
  const comb = l1 || l2 || '-';
  if (comb.length > 48 && comb.includes(', ')) {
    const parts = comb.split(', ');
    const half = Math.ceil(parts.length / 2);
    return `${parts.slice(0, half).join(', ')}\n${parts.slice(half).join(', ')}`;
  }
  return comb;
};

export const formatAnakKe = (val: any): string => {
  if (!val) return '-';
  const num = parseInt(String(val), 10);
  const words = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh'];
  if (!isNaN(num) && num >= 1 && num <= 10) {
    return `${num} (${words[num]})`;
  }
  return String(val);
};

/** Tingkatan prefix kalimat Capaian Kompetensi (CP) pada rapor. */
export interface CpPrefixTier {
  min: number;
  prefix: string;
}

/** Default sesuai template resmi rapor sekolah (formula Excel: 91/81/71/61). */
export const DEFAULT_CP_PREFIX_TIERS: CpPrefixTier[] = [
  { min: 91, prefix: 'Siswa sangat mampu ' },
  { min: 81, prefix: 'Siswa mampu ' },
  { min: 71, prefix: 'Siswa cukup mampu ' },
  { min: 61, prefix: 'Siswa perlu bimbingan ' },
  { min: 0, prefix: 'Siswa belum mampu ' },
];

/** Preset alternatif: redaksi lebih halus & bertutur (mengutamakan penguasaan, bukan penghakiman). */
export const SOFT_CP_PREFIX_TIERS: CpPrefixTier[] = [
  { min: 91, prefix: 'Peserta didik menunjukkan penguasaan yang sangat baik dalam ' },
  { min: 81, prefix: 'Peserta didik menunjukkan penguasaan yang baik dalam ' },
  { min: 71, prefix: 'Peserta didik mulai menguasai dengan cukup baik dalam ' },
  { min: 61, prefix: 'Peserta didik perlu bimbingan dalam ' },
  { min: 0, prefix: 'Peserta didik perlu pendampingan lebih lanjut dalam ' },
];

/** Katalog preset siap pakai untuk editor Setting Rapor. */
export const CP_PREFIX_PRESETS: Array<{ id: string; label: string; description: string; tiers: CpPrefixTier[] }> = [
  {
    id: 'standar',
    label: 'Standar',
    description: 'Ringkas: "Siswa mampu …"',
    tiers: DEFAULT_CP_PREFIX_TIERS,
  },
  {
    id: 'halus',
    label: 'Versi Halus',
    description: 'Bertutur: "Peserta didik menunjukkan penguasaan …"',
    tiers: SOFT_CP_PREFIX_TIERS,
  },
];

/**
 * Resolusi prefix CP berdasarkan nilai & konfigurasi tingkatan (dinamis dari Setting Rapor).
 * Bila konfigurasi kosong/tidak valid → memakai DEFAULT_CP_PREFIX_TIERS.
 */
export const resolveCpPrefix = (score: number, tiers?: CpPrefixTier[] | null): string => {
  const list =
    Array.isArray(tiers) && tiers.length > 0 && tiers.every((t) => typeof t?.prefix === 'string')
      ? tiers
      : DEFAULT_CP_PREFIX_TIERS;
  const sorted = [...list].sort((a, b) => Number(b.min) - Number(a.min));
  const match = sorted.find((t) => score >= Number(t.min));
  return (match || sorted[sorted.length - 1])?.prefix ?? '';
};

export interface CapaianKompetensiResolution {
  text: string;
  isFallback: boolean;
  hasScore: boolean;
}

/**
 * Resolusi Teks Capaian Kompetensi (CP) Standar Zero-Fallback e-Rapor
 * 
 * Aturan Zero Fallback:
 * 1. Tidak mengarang narasi palsu jika guru belum mengisi capaian pembelajaran.
 * 2. Jika nilai atau deskripsi CP belum ada, sistem mengembalikan pesan eksplisit dengan `isFallback: true`.
 * 3. Teks fallback wajib dirender dengan gaya teks MERAH (#dc2626 / [220, 38, 38]) baik di layar maupun PDF cetak.
 */
export const resolveCapaianKompetensi = (
  mapel: {
    catatan_kompetensi?: string | null;
    capaian_kompetensi?: string | null;
    catatan_deskripsi?: string | null;
    capaian_tercapai?: string | null;
    nilai_akhir?: number | null;
    kkm?: number | null;
  },
  scoreVal?: number | string | null,
  cpPrefixTiers?: CpPrefixTier[] | null
): CapaianKompetensiResolution => {
  const hasScore =
    (mapel.nilai_akhir !== undefined && mapel.nilai_akhir !== null && Number(mapel.nilai_akhir) > 0) ||
    (scoreVal !== undefined && scoreVal !== null && scoreVal !== '-' && Number(scoreVal) > 0);

  const rawText = (
    mapel.catatan_kompetensi ||
    mapel.capaian_kompetensi ||
    mapel.catatan_deskripsi ||
    mapel.capaian_tercapai ||
    ''
  ).trim();

  // 1. Kasus: Nilai belum terinput
  if (!hasScore) {
    if (rawText && rawText !== '-' && !/^(null|undefined|kosong|-)$/i.test(rawText)) {
      return {
        text: rawText,
        isFallback: false,
        hasScore: false,
      };
    }
    return {
      text: '[Penilaian dan capaian kompetensi belum diinput]',
      isFallback: true,
      hasScore: false,
    };
  }

  // 2. Kasus: Nilai ada, periksa apakah ada teks capaian kompetensi nyata
  if (rawText && rawText !== '-' && !/^(null|undefined|kosong|-|belum ada)$/i.test(rawText)) {
    const numScore = Number(scoreVal ?? mapel.nilai_akhir ?? 0);

    // Jika sudah berupa kalimat lengkap (misal: "Siswa menunjukkan...", "Menunjukkan...", "Peserta didik...")
    if (/^(siswa|peserta didik|menunjukkan|mampu|cukup mampu|perlu bimbingan|belum mampu)\b/i.test(rawText)) {
      return {
        text: rawText,
        isFallback: false,
        hasScore: true,
      };
    }

    // Jika berupa frasa kompetensi (misal: "menganalisis teks anekdot"), bungkus naratif standar.
    // Ambang & redaksi dapat dikonfigurasi dinamis via Setting Rapor (default: 91/81/71/61).
    const lowerFirst = rawText.charAt(0).toLowerCase() + rawText.slice(1);
    const formattedText = `${resolveCpPrefix(numScore, cpPrefixTiers)}${lowerFirst}`;

    return {
      text: formattedText,
      isFallback: false,
      hasScore: true,
    };
  }

  // 3. Kasus Zero Fallback: Nilai terinput namun teks CP belum diisi oleh guru
  return {
    text: '[Capaian kompetensi belum diisi oleh guru mata pelajaran]',
    isFallback: true,
    hasScore: true,
  };
};

export interface FormattedKokurikulerParts {
  body: string;
  boldSuffix: string;
}

/**
 * SSOT Normalisasi Teks Kokurikuler:
 * Memindahkan "Predikat: X — ..." dari depan ke akhir sebagai kalimat penutup
 * agar konsisten tampil bold di belakang pada Preset 2 Kelompok & Preset 4 Kelompok.
 */
export const formatKokurikulerParts = (rawText?: string | null): FormattedKokurikulerParts => {
  const text = String(rawText || '').trim();
  if (!text) return { body: '', boldSuffix: '' };

  const legacyMatch = text.match(/^predikat\s*:\s*(.+?)\s*(?:—|–|-)\s*(.+)$/i);
  if (legacyMatch) {
    const pred = legacyMatch[1].trim();
    const desc = legacyMatch[2].replace(/\.+$/, '').trim();
    return {
      body: desc ? `${desc}, ` : '',
      boldSuffix: `dan memperoleh predikat ${pred}.`,
    };
  }

  const soloMatch = text.match(/^predikat\s*:\s*(.+)$/i);
  if (soloMatch) {
    return {
      body: 'Peserta didik ',
      boldSuffix: `memperoleh predikat ${soloMatch[1].trim()}.`,
    };
  }

  const suffixMatch = text.match(
    /^(.*?)(?:,\s*)?((?:dan\s+)?memperoleh\s+(?:prestasi\s+)?(?:dengan\s+)?predikat\s+[^.]+|dengan\s+(?:perolehan\s+)?predikat\s+[^.]+)\.?$/i
  );
  if (suffixMatch) {
    const bodyPart = suffixMatch[1].replace(/[,\s]+$/, '').trim();
    const clausePart = suffixMatch[2].trim();
    return {
      body: bodyPart ? `${bodyPart}, ` : '',
      boldSuffix: `${clausePart}.`,
    };
  }

  const ketarunaanMatch = text.match(
    /^(.*?\S)\s+(dengan\s+(?:predikat\s+)?(?:sangat\s+baik|amat\s+baik|baik|cukup|kurang|perlu\s+bimbingan))\.?$/i
  );
  if (ketarunaanMatch) {
    return {
      body: `${ketarunaanMatch[1].trim()} `,
      boldSuffix: `${ketarunaanMatch[2].trim()}.`,
    };
  }

  return { body: text, boldSuffix: '' };
};

export interface FormattedEkskulKeteranganParts {
  body: string;
  boldSuffix: string;
  fullText: string;
}

/**
 * SSOT Keterangan Ekstrakurikuler:
 * Memastikan setiap baris ekstrakurikuler selalu membawa predikat jika tersedia.
 */
export const formatEkskulKeterangan = (item: {
  nama_ekskul?: string | null;
  nama?: string | null;
  predikat?: string | null;
  keterangan?: string | null;
}): FormattedEkskulKeteranganParts => {
  const nama = String(item.nama_ekskul || item.nama || '').trim();
  const pred = String(item.predikat || '').trim();
  const rawDesc = String(item.keterangan || '').trim();

  let fullText = '';
  if (rawDesc && rawDesc !== '-') {
    if (pred && pred !== '-' && !/\bpredikat\b/i.test(rawDesc)) {
      fullText = `${rawDesc.replace(/\.+$/, '').trim()}, dan memperoleh prestasi dengan predikat ${pred}.`;
    } else {
      fullText = rawDesc;
    }
  } else if (pred && pred !== '-') {
    fullText = `Melaksanakan kegiatan ekstrakurikuler ${nama} dengan baik, dan memperoleh prestasi dengan predikat ${pred}.`;
  } else {
    return { body: '-', boldSuffix: '', fullText: '-' };
  }

  const suffixMatch = fullText.match(
    /^(.*?)(?:,\s*)?((?:dan\s+)?memperoleh\s+(?:prestasi\s+)?(?:dengan\s+)?predikat\s+[^.]+|dengan\s+predikat\s+[^.]+)\.?$/i
  );
  if (suffixMatch) {
    const bodyPart = suffixMatch[1].replace(/[,\s]+$/, '').trim();
    const clausePart = suffixMatch[2].trim();
    return {
      body: bodyPart ? `${bodyPart}, ` : '',
      boldSuffix: `${clausePart}.`,
      fullText,
    };
  }

  return { body: fullText, boldSuffix: '', fullText };
};

/**
 * Batasi jumlah ekstrakurikuler pada rapor semester agar Halaman 2 tetap muat bersama blok tanda tangan.
 * Memprioritaskan item yang sudah memiliki predikat atau keterangan lengkap.
 */
export const pruneRaporEkskulList = <T extends Record<string, any>>(
  items: T[] | null | undefined,
  maxItems = 4
): T[] => {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (items.length <= maxItems) return items;

  const score = (e: any): number => {
    const hasPred = Boolean(e?.predikat && String(e.predikat).trim() !== '' && String(e.predikat).trim() !== '-');
    const hasDesc = Boolean(e?.keterangan && String(e.keterangan).trim() !== '' && String(e.keterangan).trim() !== '-');
    return (hasPred ? 2 : 0) + (hasDesc ? 1 : 0);
  };

  return [...items]
    .map((item, idx) => ({ item, idx, s: score(item) }))
    .sort((a, b) => b.s - a.s || a.idx - b.idx)
    .slice(0, maxItems)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.item);
};
