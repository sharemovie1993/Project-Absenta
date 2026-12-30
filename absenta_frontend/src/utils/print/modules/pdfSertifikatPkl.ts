import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatNip, normalizeStudentIdentity } from '@/utils/academic/academicIdentityNormalizer';

export interface SertifikatPklPrintData {
  nomor_sertifikat?: string;
  durasi_jp?: number | string;
  tanggal_terbit?: string;
  tanggal_mulai?: string | Date | null;
  tanggal_selesai?: string | Date | null;
  // Adaptive assessment config (from HubinSettings)
  assessment_mode?: 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';
  weight_dudi?: number;
  weight_laporan?: number;
  weight_sidang?: number;
  weight_soft_skill?: number;
  weight_hard_skill?: number;
  sekolah?: {
    nama?: string;
    alamat?: string;
    kota?: string;
    kode_pos?: string;
    telepon?: string;
    email?: string;
    website?: string;
    kepala_sekolah?: string;
    nip_kepala?: string;
    logo_url?: string;
    logo_daerah?: string;
    nama_dinas_atas?: string;
    nama_dinas_bawah?: string;
    nama_cabang_dinas?: string;
    print_header_lines?: string[] | any[];
  };
  siswa: {
    nama_siswa: string;
    nis?: string;
    nisn?: string;
    tempat_lahir?: string;
    tanggal_lahir?: string | Date;
    foto?: string | null;
    program_keahlian?: string;
    konsentrasi_keahlian?: string;
    nama_kelas?: string;
  };
  mitra: {
    nama: string;
    alamat?: string;
    penanggung_jawab_nama?: string;
    penanggung_jawab_jabatan?: string;
    instruktur_nama?: string;
  };
  /** Pembimbing sekolah – needed for bipartit TTD on COMPOSITE mode */
  pembimbing?: {
    nama?: string | null;
    nip?: string | null;
  };
  penilaian: {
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
    /** Additional scores for COMPOSITE / DUDI_SIDANG mode */
    nilai_laporan?: number | null;
    nilai_sidang?: number | null;
    sidang_materi?: number | null;
    sidang_komunikasi?: number | null;
    sidang_portofolio?: number | null;
    sidang_sikap?: number | null;
  };
}

export interface SidangAspectRow {
  no: string;
  label: string;
  value: number;
  weight: number;
}

export function buildSidangAspectRows(penilaian: SertifikatPklPrintData['penilaian']): SidangAspectRow[] {
  const items: Array<{ label: string; raw: number | null | undefined; weight: number }> = [
    { label: 'Penguasaan Materi', raw: penilaian.sidang_materi, weight: 40 },
    { label: 'Presentasi & Komunikasi', raw: penilaian.sidang_komunikasi, weight: 25 },
    { label: 'Laporan / Portofolio PKL', raw: penilaian.sidang_portofolio, weight: 20 },
    { label: 'Sikap & Etika', raw: penilaian.sidang_sikap, weight: 15 },
  ];
  return items
    .filter((it) => it.raw !== null && it.raw !== undefined && !Number.isNaN(Number(it.raw)) && Number(it.raw) > 0)
    .map((it, idx) => ({
      no: String(idx + 1),
      label: it.label,
      value: Number(it.raw),
      weight: it.weight,
    }));
}

export const getPredikatHuruf = (score: number | null | undefined): string => {
  if (score === null || score === undefined || isNaN(score)) return '-';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'E';
};

export const getPredikatLabel = (score: number | null | undefined): string => {
  if (score === null || score === undefined || isNaN(score)) return '-';
  if (score >= 90) return 'AMAT BAIK';
  if (score >= 80) return 'BAIK';
  if (score >= 70) return 'CUKUP BAIK';
  if (score >= 60) return 'KURANG BAIK';
  return 'SANGAT KURANG';
};

export interface ClassicExtendedAspectRow {
  no: string;
  label: string;
  value: number | null;
  huruf: string;
}

export interface ClassicExtendedSummaryRow {
  label: string;
  angka: string;
  huruf: string;
}

export interface ClassicExtendedLegendRow {
  no: string;
  range: string;
  huruf: string;
  predikat: string;
}

export interface ClassicExtendedModel {
  student: ReturnType<typeof normalizeStudentIdentity>;
  schoolTitleName: string;
  waktuPelaksanaan: string;
  dudiWeight: number;
  laporanWeight: number;
  sidangWeight: number;
  hasSectionC: boolean;
  softSkillTitle: string;
  hardSkillTitle: string;
  sectionCTitle: string;
  softRows: ClassicExtendedAspectRow[];
  hardRows: ClassicExtendedAspectRow[];
  sectionCRows: ClassicExtendedAspectRow[];
  summaryRows: ClassicExtendedSummaryRow[];
  legendRows: ClassicExtendedLegendRow[];
  avgScore: number;
  avgScoreFormatted: string;
  predikatHuruf: string;
  predikatTitle: string;
}

const UPPER_ACRONYMS = new Set([
  'SMK', 'SMKN', 'SMKS', 'SMA', 'SMAN', 'MA', 'MAN', 'PKL', 'KCD', 'UPTD', 'BLUD',
  'NIS', 'NISN', 'TKJ', 'TJKT', 'RPL', 'PPLG', 'AKL', 'MPLB', 'TSM', 'TBSM',
  'TKR', 'TKRO', 'TAV', 'TEI', 'DKV',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
]);

function toFormalSchoolTitle(rawName?: string | null): string {
  const clean = String(rawName || '').trim();
  if (!clean) return 'Sekolah';
  return clean
    .split(/\s+/)
    .map((word) => {
      const bare = word.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (UPPER_ACRONYMS.has(bare)) return word.toUpperCase();
      if (/^\d+$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function toValidScore(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return !Number.isNaN(n) && n > 0 ? n : null;
}

function getClassicExtendedHuruf(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score) || score <= 0) return '-';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  return 'D';
}

function formatScoreId(val: number, forceDecimals = false): string {
  const rounded = Math.round(val * 100) / 100;
  if (!forceDecimals && Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace('.', ',');
}

function formatPredikatTitle(score: number, customLabel?: string | null): string {
  const raw = String(customLabel || '').trim();
  if (raw) {
    const up = raw.toUpperCase();
    if (up === 'AMAT BAIK' || up === 'SANGAT BAIK') return 'Sangat Baik';
    if (up === 'BAIK') return 'Baik';
    if (up === 'CUKUP' || up === 'CUKUP BAIK') return 'Cukup';
    if (up === 'KURANG' || up === 'KURANG BAIK') return 'Kurang';
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }
  if (score >= 90) return 'Sangat Baik';
  if (score >= 80) return 'Baik';
  if (score >= 70) return 'Cukup';
  return 'Kurang';
}

const CLASSIC_EXTENDED_LEGEND_ROWS: ClassicExtendedLegendRow[] = [
  { no: '1.', range: '90,00 - 100', huruf: 'A', predikat: 'Sangat Baik' },
  { no: '2.', range: '80,00 - 89,99', huruf: 'B', predikat: 'Baik' },
  { no: '3.', range: '70,00 - 79,99', huruf: 'C', predikat: 'Cukup' },
  { no: '4.', range: '< 70,00', huruf: 'D', predikat: 'Kurang' },
];

/**
 * Pure SSOT model builder untuk varian Sertifikat PKL Klasik Lengkap (CLASSIC_EXTENDED).
 * Seluruh bobot, aspek penilaian, skor, dan predikat diambil 100% dinamis dari DB/HubinSetting.
 */
export function buildClassicExtendedModel(
  data: SertifikatPklPrintData,
  periodeMulai?: string | Date | null,
  periodeSelesai?: string | Date | null
): ClassicExtendedModel {
  const student = normalizeStudentIdentity(data.siswa);
  const schoolTitleName = toFormalSchoolTitle(data.sekolah?.nama);

  const startRaw = periodeMulai ?? data.tanggal_mulai ?? null;
  const endRaw = periodeSelesai ?? data.tanggal_selesai ?? null;
  const startStr = startRaw ? formatTanggalIndonesia(startRaw) : '';
  const endStr = endRaw ? formatTanggalIndonesia(endRaw) : '';
  const waktuPelaksanaan =
    startStr && startStr !== '-' && endStr && endStr !== '-'
      ? `${startStr} s.d. ${endStr}`
      : startStr && startStr !== '-'
      ? startStr
      : endStr && endStr !== '-'
      ? endStr
      : '-';

  const p = data.penilaian || {};
  const isComposite = data.assessment_mode === 'COMPOSITE';
  const isDudiSidang = data.assessment_mode === 'DUDI_SIDANG';
  const hasSectionC = isComposite || isDudiSidang;

  const dudiWeight = hasSectionC ? (data.weight_dudi ?? 70) : 100;
  const defaultSoft = dudiWeight === 70 ? 40 : Math.round((dudiWeight * 4) / 7);
  const softWeight = data.weight_soft_skill ?? defaultSoft;
  const hardWeight = data.weight_hard_skill ?? Math.max(0, dudiWeight - softWeight);
  const laporanWeight = isComposite ? (data.weight_laporan ?? 15) : 0;
  const sidangWeight = hasSectionC ? (data.weight_sidang ?? (isDudiSidang ? 30 : 15)) : 0;

  const makeRow = (no: string, label: string, raw: unknown): ClassicExtendedAspectRow => {
    const val = toValidScore(raw);
    return { no, label, value: val, huruf: getClassicExtendedHuruf(val) };
  };

  const softRows: ClassicExtendedAspectRow[] = [
    makeRow('1.', 'Inisiatif, Kerajinan, Kreativitas', p.soft_kerajinan_inisiatif),
    makeRow('2.', 'Kedisiplinan', p.soft_kedisiplinan),
    makeRow('3.', 'Kejujuran', p.soft_kejujuran),
    makeRow('4.', 'Kerja sama', p.soft_kerjasama),
    makeRow('5.', 'Tanggung jawab', p.soft_tanggung_jawab),
  ];

  const hardRows: ClassicExtendedAspectRow[] = [
    makeRow('1.', 'Penerapan SOP dan K3LH', p.hard_sop_k3lh),
    makeRow('2.', 'Kompetensi Teknis Keahlian', p.hard_kompetensi_teknis),
    makeRow('3.', 'Memahami alur pekerjaan dan bisnisnya', p.hard_alur_bisnis),
  ];

  const softSkillTitle = `SOFT SKILL (Bobot ${softWeight}%)`;
  const hardSkillTitle = `HARD SKILL (Bobot ${hardWeight}%)`;
  const sectionCTitle = isComposite
    ? `EVALUASI SEKOLAH (Bobot Laporan ${laporanWeight}% & Sidang ${sidangWeight}%)`
    : `UJIAN / PRESENTASI JURNAL PKL (Bobot ${sidangWeight}%)`;

  const sidangAspects = buildSidangAspectRows(p);
  const sectionCRows: ClassicExtendedAspectRow[] = [];
  if (hasSectionC) {
    let idx = 1;
    if (isComposite) {
      sectionCRows.push(
        makeRow(`${idx}.`, 'Laporan Praktik Kerja Lapangan', p.nilai_laporan)
      );
      idx += 1;
    }
    if (sidangAspects.length > 0) {
      sidangAspects.forEach((aspect) => {
        sectionCRows.push(
          makeRow(`${idx}.`, aspect.label, aspect.value)
        );
        idx += 1;
      });
    } else {
      sectionCRows.push(
        makeRow(`${idx}.`, 'Ujian / Presentasi Jurnal PKL', p.nilai_sidang)
      );
    }
  }

  const softNums = softRows
    .map((r) => r.value)
    .filter((v): v is number => v !== null && !Number.isNaN(v) && v > 0);
  const hardNums = hardRows
    .map((r) => r.value)
    .filter((v): v is number => v !== null && !Number.isNaN(v) && v > 0);
  const dudiNums = [...softNums, ...hardNums];
  const dudiSum = dudiNums.reduce((a, b) => a + b, 0);
  const softAvg = softNums.length > 0 ? softNums.reduce((a, b) => a + b, 0) / softNums.length : null;
  const hardAvg = hardNums.length > 0 ? hardNums.reduce((a, b) => a + b, 0) / hardNums.length : null;
  const dudiAvg =
    softAvg !== null && hardAvg !== null
      ? (softAvg * softWeight + hardAvg * hardWeight) / (softWeight + hardWeight)
      : softAvg ?? hardAvg;

  const laporanScore = toValidScore(p.nilai_laporan);
  let sidangScore = toValidScore(p.nilai_sidang);
  if (sidangScore === null && sidangAspects.length > 0) {
    let tScore = 0;
    let tWeight = 0;
    sidangAspects.forEach((a) => {
      tScore += a.value * a.weight;
      tWeight += a.weight;
    });
    if (tWeight > 0) {
      sidangScore = Math.round((tScore / tWeight) * 10) / 10;
    }
  }

  let avgScore = 0;
  const storedFinal = toValidScore(p.nilai_akhir_pkl);
  if (storedFinal !== null) {
    avgScore = storedFinal;
  } else if (isComposite) {
    let scoreSum = 0;
    let wSum = 0;
    if (dudiAvg !== null) { scoreSum += dudiAvg * dudiWeight; wSum += dudiWeight; }
    if (laporanScore !== null) { scoreSum += laporanScore * laporanWeight; wSum += laporanWeight; }
    if (sidangScore !== null) { scoreSum += sidangScore * sidangWeight; wSum += sidangWeight; }
    avgScore = wSum > 0 ? scoreSum / wSum : 0;
  } else if (isDudiSidang) {
    let scoreSum = 0;
    let wSum = 0;
    if (dudiAvg !== null) { scoreSum += dudiAvg * dudiWeight; wSum += dudiWeight; }
    if (sidangScore !== null) { scoreSum += sidangScore * sidangWeight; wSum += sidangWeight; }
    avgScore = wSum > 0 ? scoreSum / wSum : 0;
  } else if (dudiAvg !== null) {
    avgScore = dudiAvg;
  }

  const roundedAvgScore = avgScore > 0 ? Math.round(avgScore) : 0;
  const avgScoreFormatted = roundedAvgScore > 0 ? String(roundedAvgScore) : '';
  const predikatHuruf = getClassicExtendedHuruf(roundedAvgScore);
  const predikatTitle = roundedAvgScore > 0 ? formatPredikatTitle(roundedAvgScore, p.predikat_pkl) : '-';

  const summaryRows: ClassicExtendedSummaryRow[] = [];
  if (!hasSectionC) {
    summaryRows.push({
      label: 'Jumlah Nilai',
      angka: dudiNums.length > 0 ? formatScoreId(dudiSum, false) : '',
      huruf: '',
    });
  } else {
    const roundedDudiAvg = dudiAvg !== null ? Math.round(dudiAvg) : null;
    const roundedSidangScore = sidangScore !== null ? Math.round(sidangScore) : null;
    summaryRows.push({
      label: `Rata-Rata Nilai Industri / DUDI (Bobot ${dudiWeight}%)`,
      angka: roundedDudiAvg !== null ? String(roundedDudiAvg) : '',
      huruf: getClassicExtendedHuruf(roundedDudiAvg) !== '-' ? getClassicExtendedHuruf(roundedDudiAvg) : '',
    });
    if (sidangAspects.length > 0) {
      summaryRows.push({
        label: `Nilai Ujian / Presentasi Jurnal PKL (Bobot ${sidangWeight}%)`,
        angka: roundedSidangScore !== null ? String(roundedSidangScore) : '',
        huruf: getClassicExtendedHuruf(roundedSidangScore) !== '-' ? getClassicExtendedHuruf(roundedSidangScore) : '',
      });
    }
  }
  summaryRows.push({
    label: 'Nilai Akhir Rata-Rata',
    angka: avgScore > 0 ? avgScoreFormatted : '',
    huruf: predikatHuruf !== '-' ? predikatHuruf : '',
  });

  return {
    student,
    schoolTitleName,
    waktuPelaksanaan,
    dudiWeight,
    laporanWeight,
    sidangWeight,
    hasSectionC,
    softSkillTitle,
    hardSkillTitle,
    sectionCTitle,
    softRows,
    hardRows,
    sectionCRows,
    summaryRows,
    legendRows: CLASSIC_EXTENDED_LEGEND_ROWS,
    avgScore,
    avgScoreFormatted,
    predikatHuruf,
    predikatTitle,
  };
}

export const formatTanggalIndonesia = (dateVal?: string | Date | null): string => {
  if (!dateVal) return '-';
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch {
    return String(dateVal);
  }
};

/**
 * Downscale and optimize images for PDF embedding (300 DPI equivalent)
 * Prevents bloated PDF files (shrinks from 26MB+ down to < 200KB)
 */
export const optimizeImageForPdf = (
  src?: string | null,
  maxDim: number = 400
): Promise<{ dataUrl: string; width: number; height: number; aspect: number } | null> => {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let width = img.naturalWidth || img.width || 1;
      let height = img.naturalHeight || img.height || 1;
      const aspect = width / height;

      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: src, width, height, aspect });
        return;
      }

      const isPngOrSvg = src.startsWith('data:image/png') || src.startsWith('data:image/svg') || src.toLowerCase().endsWith('.png');
      if (!isPngOrSvg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);

      // Use JPEG with 0.82 quality for photos, or PNG for transparent seals
      const mimeType = isPngOrSvg ? 'image/png' : 'image/jpeg';
      const dataUrl = canvas.toDataURL(mimeType, 0.82);
      resolve({ dataUrl, width, height, aspect });
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
};

export const renderSertifikatFront = (
  doc: jsPDF,
  data: SertifikatPklPrintData,
  options?: {
    logoDaerahBase64?: string | null;
    logoSekolahBase64?: string | null;
    logoDaerahAspect?: number | null;
    logoSekolahAspect?: number | null;
    fotoSiswaBase64?: string | null;
    templateVariant?: 'CLASSIC_FORMAL' | 'CLASSIC_EXTENDED';
    showDefaultKop?: boolean;
    customIntroText?: string;
    customFooterNote?: string;
    periodeMulai?: string | Date | null;
    periodeSelesai?: string | Date | null;
    frontSigners?: PdfBackSignerSlot[];
  }
) => {
  const isExtended = options?.templateVariant === 'CLASSIC_EXTENDED';
  const showDefaultKop = options?.showDefaultKop !== false;
  const pageWidth = 297;
  const namaSekolah = data.sekolah?.nama || '';
  const alamatSekolah = data.sekolah?.alamat || '';
  const websiteSekolah = data.sekolah?.website || '';
  const emailSekolah = data.sekolah?.email || '';
  const kotaSekolah = data.sekolah?.kota || '';
  const kepalaSekolahNama = data.sekolah?.kepala_sekolah || '';
  const kepalaSekolahNip = data.sekolah?.nip_kepala || '';
  const nomorSertifikat = data.nomor_sertifikat || '-';

  const durasiJp = data.durasi_jp ? String(data.durasi_jp) : '-';
  const tanggalTerbit =
    data.tanggal_terbit ||
    (kotaSekolah ? `${kotaSekolah}, ${formatTanggalIndonesia(new Date())}` : formatTanggalIndonesia(new Date()));

  const { siswa, mitra, penilaian } = data;
  const normalizedSiswa = normalizeStudentIdentity(siswa);

  if (isExtended) {
    doc.setDrawColor(90, 122, 168);
    doc.setLineWidth(0.35);
    doc.rect(8, 8, 281, 194);
    doc.setDrawColor(0, 0, 0);
  }

  const dudiScores = [
    penilaian.hard_kompetensi_teknis,
    penilaian.hard_sop_k3lh,
    penilaian.hard_alur_bisnis,
    penilaian.soft_kedisiplinan,
    penilaian.soft_kerajinan_inisiatif,
    penilaian.soft_kerjasama,
    penilaian.soft_kejujuran,
    penilaian.soft_tanggung_jawab,
  ].filter((v): v is number => typeof v === 'number' && !Number.isNaN(v) && v > 0);
  const totalScore = dudiScores.reduce((acc, s) => acc + s, 0);
  const dudiAvgScore = dudiScores.length > 0 ? totalScore / dudiScores.length : 0;
  const effectiveScore = toValidScore(penilaian.nilai_akhir_pkl) ?? dudiAvgScore;
  const finalPredikat = penilaian.predikat_pkl
    ? penilaian.predikat_pkl.toUpperCase()
    : getPredikatLabel(effectiveScore);

  let lineY = isExtended ? 33 : 18;
  if (!isExtended || showDefaultKop) {
    // A. Kop Surat - Strictly synchronized with PrintHeader.tsx
    const kopStartY = isExtended ? 27 : 12;
    const maxBoxW = 26;
    const maxBoxH = 26;

    // 1. Logo Kiri (Daerah / Pemda) - Render ONLY if provided, no fake fallback
    if (options?.logoDaerahBase64) {
      try {
        const aspect = options.logoDaerahAspect || (22 / 27);
        let targetW = maxBoxW;
        let targetH = maxBoxW / aspect;
        if (targetH > maxBoxH) {
          targetH = maxBoxH;
          targetW = maxBoxH * aspect;
        }
        const x = 20 + (maxBoxW - targetW) / 2;
        const y = kopStartY + (maxBoxH - targetH) / 2;
        doc.addImage(options.logoDaerahBase64, 'PNG', x, y, targetW, targetH);
      } catch (e) {
        console.warn('Failed to load logo daerah in PDF:', e);
      }
    }

    // 2. Logo Kanan (Sekolah) - Render ONLY if provided, no fake fallback
    if (options?.logoSekolahBase64) {
      try {
        const aspect = options.logoSekolahAspect || 1.0;
        let targetW = maxBoxW;
        let targetH = maxBoxW / aspect;
        if (targetH > maxBoxH) {
          targetH = maxBoxH;
          targetW = maxBoxH * aspect;
        }
        const x = (pageWidth - 20 - maxBoxW) + (maxBoxW - targetW) / 2;
        const y = kopStartY + (maxBoxH - targetH) / 2;
        doc.addImage(options.logoSekolahBase64, 'PNG', x, y, targetW, targetH);
      } catch (e) {
        console.warn('Failed to load logo sekolah in PDF:', e);
      }
    }

    // 3. Centralized Kop Surat Lines (1:1 with PrintHeader.tsx standard)
    const fallbackLines = [
      data.sekolah?.nama_dinas_atas,
      data.sekolah?.nama_dinas_bawah,
      data.sekolah?.nama_cabang_dinas,
      namaSekolah,
    ].filter((l): l is string => Boolean(l && l.trim()));

    const rawLines =
      data.sekolah?.print_header_lines && data.sekolah.print_header_lines.length > 0
        ? data.sekolah.print_header_lines
        : fallbackLines;

    const parsedHeaderLines = rawLines.map((line: any, idx: number) => {
      let textStr = '';
      let bold = true;
      let fontSize = 10;
      if (typeof line === 'object' && line !== null) {
        textStr = line.text || '';
        bold = line.bold !== false;
        fontSize = line.fontSize ? line.fontSize * 0.9 : idx === rawLines.length - 1 ? 12 : 10;
      } else {
        try {
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed === 'object' && 'text' in parsed) {
            textStr = parsed.text || '';
            bold = parsed.bold !== false;
            fontSize = parsed.fontSize ? parsed.fontSize * 0.9 : idx === rawLines.length - 1 ? 12 : 10;
          } else {
            textStr = String(line);
          }
        } catch {
          textStr = String(line);
        }
        if (idx === rawLines.length - 1) {
          fontSize = textStr.length > 35 ? 11 : 12;
        }
      }
      return { text: textStr, bold, fontSize };
    });

    let curKopY = kopStartY + 3.5;
    parsedHeaderLines.forEach((item: { text: string; bold: boolean; fontSize: number }) => {
      doc.setFont('Helvetica', item.bold ? 'bold' : 'normal');
      doc.setFontSize(item.fontSize);
      doc.text(item.text.toUpperCase(), pageWidth / 2, curKopY, { align: 'center' });
      curKopY += item.fontSize > 11 ? 5.2 : 4.2;
    });

    // Alamat & Kontak (matching PrintHeader.tsx layout)
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8);
    if (alamatSekolah) {
      const alamatText = `${alamatSekolah}${data.sekolah?.telepon ? ` | Telp: ${data.sekolah.telepon}` : ''}`;
      doc.text(alamatText, pageWidth / 2, curKopY, { align: 'center' });
      curKopY += 3.8;
    }

    const kontakParts: string[] = [];
    if (websiteSekolah) kontakParts.push(`Website: ${websiteSekolah}`);
    if (emailSekolah) kontakParts.push(`Email: ${emailSekolah}`);
    if (kontakParts.length > 0) {
      doc.setFontSize(7.5);
      doc.text(kontakParts.join(' | '), pageWidth / 2, curKopY, { align: 'center' });
      curKopY += 3.5;
    }

    // Garis Kop Pembatas (Double Line)
    lineY = Math.max(kopStartY + maxBoxH + 2, curKopY + 1.5);
    doc.setLineWidth(0.8);
    doc.line(20, lineY, pageWidth - 20, lineY);
    doc.setLineWidth(0.2);
    doc.line(20, lineY + 0.8, pageWidth - 20, lineY + 0.8);
  }

  // B. Judul Sertifikat & Nomor
  if (isExtended) {
    const ext = buildClassicExtendedModel(data, options?.periodeMulai, options?.periodeSelesai);
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(14.5);
    const titleY = lineY + 8.5;
    doc.text('SERTIFIKAT', pageWidth / 2, titleY, { align: 'center' });

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(12);
    const subTitle = 'PRAKTIK KERJA LAPANGAN (PKL)';
    doc.text(subTitle, pageWidth / 2, titleY + 5.5, { align: 'center' });
    const subW = doc.getTextWidth(subTitle);
    doc.setLineWidth(0.35);
    doc.line((pageWidth - subW) / 2, titleY + 7, (pageWidth + subW) / 2, titleY + 7);

    doc.setFontSize(9);
    doc.text(`Nomor : ${nomorSertifikat}`, pageWidth / 2, titleY + 11.2, { align: 'center' });

    let curY = titleY + 18;
    const introX = 56;
    doc.setFontSize(9.5);
    const introText = options?.customIntroText?.trim() || `Kepala ${ext.schoolTitleName} menerangkan bahwa:`;
    doc.text(introText, introX, curY);

    const colLabelX = 72;
    const colColonX = 148;
    const colValX = 152;
    const gap = 4.9;

    curY += 6;
    doc.setFont('Helvetica', 'normal');
    doc.text('Nama', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.setFont('Helvetica', 'bold');
    doc.text(ext.student.nama.toUpperCase(), colValX, curY);

    curY += gap;
    doc.setFont('Helvetica', 'normal');
    doc.text('Tempat Tanggal Lahir', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.text(ext.student.ttlFormatted, colValX, curY);

    curY += gap;
    doc.text('Nomor Induk Siswa (NIS)', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.text(ext.student.nis || '-', colValX, curY);

    curY += gap;
    doc.text('Nomor Induk Siswa Nasional (NISN)', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.text(ext.student.nisn || '-', colValX, curY);

    curY += gap;
    doc.text('Kompetensi Keahlian', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.text(ext.student.jurusanNama || ext.student.programKeahlian || '-', colValX, curY);

    curY += gap + 1.2;
    doc.text('Telah melaksanakan Praktik Kerja Lapangan (PKL) di:', introX, curY);

    curY += gap;
    doc.text('Nama Perusahaan /Instansi/Dunia Usaha', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.setFont('Helvetica', 'bold');
    doc.text(mitra.nama.toUpperCase(), colValX, curY);

    curY += gap;
    doc.setFont('Helvetica', 'normal');
    doc.text('Alamat', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.text(mitra.alamat || '-', colValX, curY);

    curY += gap;
    doc.text('Waktu Pelaksanaan', colLabelX, curY);
    doc.text(':', colColonX, curY);
    doc.text(ext.waktuPelaksanaan, colValX, curY);

    curY += gap + 1.5;
    doc.text(`dan telah memenuhi waktu : ${durasiJp} jam pelajaran (JP) dengan hasil : `, introX, curY);
    const prefixW = doc.getTextWidth(`dan telah memenuhi waktu : ${durasiJp} jam pelajaran (JP) dengan hasil : `);
    doc.setFont('Helvetica', 'bold');
    doc.text(ext.predikatTitle, introX + prefixW, curY);

    curY += 5;
    doc.setFont('Helvetica', 'normal');
    const footerNote =
      options?.customFooterNote?.trim() ||
      'Sertifikat ini merupakan bagian yang tidak terpisahkan dari IJAZAH siswa yang bersangkutan.';
    doc.text(footerNote, introX, curY);

    const bottomY = Math.min(153, curY + 7);
    const frontSigners = options?.frontSigners && options.frontSigners.length > 0 ? options.frontSigners : null;
    const useMultiFrontSig = Boolean(frontSigners && frontSigners.length > 1);
    const photoX = useMultiFrontSig ? 48 : 56;

    doc.setDrawColor(90, 122, 168);
    doc.setLineWidth(0.3);
    doc.rect(photoX, bottomY, 26, 35);
    doc.setDrawColor(0, 0, 0);
    const fotoToUse = options?.fotoSiswaBase64 || siswa.foto;
    if (fotoToUse) {
      try {
        doc.addImage(fotoToUse, 'JPEG', photoX, bottomY, 26, 35);
      } catch {
        doc.setFontSize(8.5);
        doc.text('Pas foto', photoX + 13, bottomY + 15.5, { align: 'center' });
        doc.text('3 x 4 cm', photoX + 13, bottomY + 20.5, { align: 'center' });
      }
    } else {
      doc.setFontSize(8.5);
      doc.text('Pas foto', photoX + 13, bottomY + 15.5, { align: 'center' });
      doc.text('3 x 4 cm', photoX + 13, bottomY + 20.5, { align: 'center' });
    }

    if (useMultiFrontSig && frontSigners) {
      const areaStartX = 78;
      const areaWidth = 200;
      const colCount = Math.min(frontSigners.length, 4);
      const colW = areaWidth / colCount;
      frontSigners.slice(0, 4).forEach((slot, idx) => {
        const cx = areaStartX + colW * idx + colW / 2;
        let hy = bottomY + 2;
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8.5);
        if (slot.showTitimangsa) {
          doc.text(tanggalTerbit, cx, hy, { align: 'center' });
          hy += 4;
        }
        if (slot.headerPrefix) {
          doc.text(slot.headerPrefix, cx, hy, { align: 'center' });
          hy += 4;
        }
        const roleLines = String(slot.roleTitle || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        roleLines.forEach((line, lIdx) => {
          doc.setFont('Helvetica', lIdx > 0 ? 'bold' : 'normal');
          let fSize = lIdx > 0 ? 8 : 8.5;
          doc.setFontSize(fSize);
          while (doc.getTextWidth(line) > colW - 6 && fSize > 5.5) {
            fSize -= 0.3;
            doc.setFontSize(fSize);
          }
          doc.text(line, cx, hy, { align: 'center' });
          hy += 3.8;
        });
        const nameY = Math.min(191, Math.max(bottomY + 30, hy + 13));
        if (slot.personName) {
          doc.setFont('Helvetica', 'bold');
          let nSize = 8.5;
          doc.setFontSize(nSize);
          while (doc.getTextWidth(slot.personName) > colW - 6 && nSize > 6) {
            nSize -= 0.3;
            doc.setFontSize(nSize);
          }
          doc.text(slot.personName, cx, nameY, { align: 'center' });
        }
        const nipLabel = formatNip(slot.nip);
        if (nipLabel) {
          doc.setFont('Helvetica', 'normal');
          doc.setFontSize(7.8);
          doc.text(nipLabel, cx, nameY + 4.2, { align: 'center' });
        }
      });
    } else {
      // Geser 2 cm (20 mm) ke kiri & naik 5 mm agar bebas dari ornamen sudut kanan bawah kertas blangko
      const sigX = 192;
      const sigBaseY = bottomY - 5;
      doc.setFontSize(9.5);
      doc.setFont('Helvetica', 'normal');
      doc.text(tanggalTerbit, sigX, sigBaseY + 4, { align: 'left' });
      doc.text('Kepala Sekolah,', sigX, sigBaseY + 9, { align: 'left' });

      const kepsekNameY = Math.min(186, sigBaseY + 35);
      doc.setFont('Helvetica', 'bold');
      doc.text(kepalaSekolahNama, sigX, kepsekNameY, { align: 'left' });
      if (kepalaSekolahNama) {
        const kepsekNameW = doc.getTextWidth(kepalaSekolahNama);
        doc.setLineWidth(0.3);
        doc.line(sigX, kepsekNameY + 0.8, sigX + kepsekNameW, kepsekNameY + 0.8);
      }
      const formattedNip = formatNip(kepalaSekolahNip);
      if (formattedNip) {
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(formattedNip, sigX, kepsekNameY + 4.5, { align: 'left' });
      }
    }
    return;
  }

  // B. Judul Sertifikat & Nomor
  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(13);
  const titleY = lineY + 11;
  doc.text('SERTIFIKAT PRAKTIK KERJA LAPANGAN', pageWidth / 2, titleY, { align: 'center' });
  
  const titleWidth = doc.getTextWidth('SERTIFIKAT PRAKTIK KERJA LAPANGAN');
  doc.setLineWidth(0.4);
  doc.line((pageWidth - titleWidth) / 2, titleY + 1, (pageWidth + titleWidth) / 2, titleY + 1);

  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Nomor : ${nomorSertifikat}`, pageWidth / 2, titleY + 5.5, { align: 'center' });

  // C. Pembuka
  let curY = titleY + 14;
  doc.setFontSize(9.5);
  doc.text(`Kepala ${namaSekolah.replace('SEKOLAH MENENGAH KEJURUAN', 'Sekolah Menengah Kejuruan (SMK)')} menerangkan bahwa :`, 20, curY);

  // D. Biodata Siswa
  const colLabelX = 35;
  const colColonX = 85;
  const colValX = 88;
  const lineSpacing = 5.2;

  curY += 7;
  doc.setFont('Helvetica', 'normal');
  doc.text('Nama', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.setFont('Helvetica', 'bold');
  doc.text(siswa.nama_siswa.toUpperCase(), colValX, curY);

  curY += lineSpacing;
  doc.setFont('Helvetica', 'normal');
  doc.text('Tempat, Tanggal Lahir', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.text(normalizedSiswa.ttlFormatted, colValX, curY);

  curY += lineSpacing;
  doc.text('Nomor Induk Siswa', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.text(normalizedSiswa.nis || '-', colValX, curY);

  curY += lineSpacing;
  doc.text('Program Keahlian', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.text(normalizedSiswa.programKeahlian, colValX, curY);

  curY += lineSpacing;
  doc.text('Konsentrasi Keahlian', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.text(normalizedSiswa.jurusanNama, colValX, curY);

  // E. Data Pelaksanaan PKL
  curY += lineSpacing + 1;
  doc.text('Telah melaksanakan Praktik Kerja Lapangan di', 20, curY);
  doc.text(':', colColonX, curY);

  curY += lineSpacing;
  doc.text('Nama Perusahaan/Instansi', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.setFont('Helvetica', 'bold');
  doc.text(mitra.nama.toUpperCase(), colValX, curY);

  curY += lineSpacing;
  doc.setFont('Helvetica', 'normal');
  doc.text('Alamat', colLabelX, curY);
  doc.text(':', colColonX, curY);
  doc.text(`(${mitra.alamat || '-'})`, colValX, curY);

  // F. Klausul Pemenuhan JP & Ijazah
  curY += 8;
  doc.setFont('Helvetica', 'normal');
  doc.text('dan telah memenuhi', 20, curY);
  doc.setFont('Helvetica', 'bold');
  doc.text(`  ${durasiJp} Jam Pelajaran (JP)`, 53, curY);
  doc.setFont('Helvetica', 'normal');
  doc.text('  dengan hasil', 97, curY);
  doc.setFont('Helvetica', 'bold');
  doc.text(`  ${finalPredikat}`, 118, curY);

  curY += 5.2;
  doc.setFont('Helvetica', 'normal');
  doc.text('Sertifikat ini merupakan bagian yang tidak terpisahkan dari IJAZAH siswa yang bersangkutan.', 20, curY);

  // G. Bagian Bawah: Pasfoto 3x4 & Tanda Tangan Kepsek
  const bottomY = curY + 12;

  doc.setLineWidth(0.3);
  doc.rect(35, bottomY, 28, 38);
  const fotoToUse = options?.fotoSiswaBase64 || siswa.foto;
  if (fotoToUse) {
    try {
      doc.addImage(fotoToUse, 'JPEG', 35, bottomY, 28, 38);
    } catch {
      doc.setFontSize(8.5);
      doc.setFont('Helvetica', 'normal');
      doc.text('foto', 49, bottomY + 18, { align: 'center' });
      doc.text('3x4', 49, bottomY + 23, { align: 'center' });
    }
  } else {
    doc.setFontSize(8.5);
    doc.setFont('Helvetica', 'normal');
    doc.text('foto', 49, bottomY + 18, { align: 'center' });
    doc.text('3x4', 49, bottomY + 23, { align: 'center' });
  }

  const sigX = 230;
  doc.setFontSize(9.5);
  doc.setFont('Helvetica', 'normal');
  doc.text(tanggalTerbit, sigX, bottomY + 4, { align: 'center' });
  doc.text('Kepala sekolah,', sigX, bottomY + 9, { align: 'center' });

  const kepsekNameY = bottomY + 33;
  doc.setFont('Helvetica', 'bold');
  doc.text(kepalaSekolahNama, sigX, kepsekNameY, { align: 'center' });
  const nameWidth = doc.getTextWidth(kepalaSekolahNama);
  doc.setLineWidth(0.3);
  doc.line(sigX - nameWidth / 2, kepsekNameY + 0.8, sigX + nameWidth / 2, kepsekNameY + 0.8);

  const kepsekNipFormatted = formatNip(kepalaSekolahNip);
  if (kepsekNipFormatted) {
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(kepsekNipFormatted, sigX, kepsekNameY + 5, { align: 'center' });
  }
};

export interface PdfBackSignerSlot {
  headerPrefix?: string;
  roleTitle: string;
  personName: string;
  nip?: string;
  showTitimangsa?: boolean;
}

export const renderSertifikatBack = (
  doc: jsPDF,
  data: SertifikatPklPrintData,
  options?: {
    showDudiName?: boolean;
    showPicName?: boolean;
    picNama?: string;
    picJabatan?: string;
    backSigners?: PdfBackSignerSlot[];
    templateVariant?: 'CLASSIC_FORMAL' | 'CLASSIC_EXTENDED';
    periodeMulai?: string | Date | null;
    periodeSelesai?: string | Date | null;
  }
) => {
  const showDudiName = options?.showDudiName ?? true;
  const showPicName = options?.showPicName ?? true;
  const pageWidth = 297;
  const { siswa, mitra, penilaian } = data;
  const normalizedSiswa = normalizeStudentIdentity(siswa);

  if (options?.templateVariant === 'CLASSIC_EXTENDED') {
    const ext = buildClassicExtendedModel(data, options?.periodeMulai, options?.periodeSelesai);
    const totalRows =
      2 +
      1 +
      ext.softRows.length +
      1 +
      ext.hardRows.length +
      (ext.hasSectionC ? 1 + ext.sectionCRows.length : 0) +
      ext.summaryRows.length;
    const isDenseBack = totalRows >= 18;

    doc.setDrawColor(90, 122, 168);
    doc.setLineWidth(0.35);
    doc.rect(8, 8, 281, 194);
    doc.setDrawColor(0, 0, 0);

    const backTopOffset = ext.hasSectionC ? 10.5 : 17;
    doc.setFont('Times', 'normal');
    doc.setFontSize(ext.hasSectionC ? 11 : 12);
    doc.text('Daftar Nilai', pageWidth / 2, 14.5 + backTopOffset, { align: 'center' });
    doc.setFontSize(ext.hasSectionC ? 12 : 13);
    doc.text('PRAKTIK KERJA LAPANGAN (PKL)', pageWidth / 2, 20 + backTopOffset, { align: 'center' });

    let curY = 25.5 + backTopOffset;
    const labelX = 72;
    const colonX = 148;
    const valX = 152;
    const gap = ext.hasSectionC ? 3.8 : 4.4;
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(ext.hasSectionC ? 8.2 : 8.8);

    doc.text('Nama', labelX, curY);
    doc.text(':', colonX, curY);
    doc.setFont('Helvetica', 'bold');
    doc.text(ext.student.nama.toUpperCase(), valX, curY);

    curY += gap;
    doc.setFont('Helvetica', 'normal');
    doc.text('Nomor Induk Siswa (NIS)', labelX, curY);
    doc.text(':', colonX, curY);
    doc.text(ext.student.nis || '-', valX, curY);

    curY += gap;
    doc.text('Nomor Induk Siswa Nasional (NISN)', labelX, curY);
    doc.text(':', colonX, curY);
    doc.text(ext.student.nisn || '-', valX, curY);

    curY += gap;
    doc.text('Kompetensi Keahlian', labelX, curY);
    doc.text(':', colonX, curY);
    doc.text(ext.student.jurusanNama || ext.student.programKeahlian || '-', valX, curY);

    curY += gap;
    doc.text('Nama Perusahaan /Instansi/Dunia Usaha', labelX, curY);
    doc.text(':', colonX, curY);
    doc.setFont('Helvetica', 'bold');
    doc.text(mitra.nama.toUpperCase(), valX, curY);

    const extBody: any[] = [
      [
        { content: 'A.', styles: { fontStyle: 'bold', halign: 'center' } },
        {
          content: ext.softSkillTitle,
          colSpan: 3,
          styles: { fontStyle: 'bold', halign: 'left' },
        },
      ],
      ...ext.softRows.map((r) => [
        { content: '', styles: { halign: 'center' } },
        { content: `    ${r.no}  ${r.label}`, styles: { halign: 'left' } },
        { content: r.value !== null ? String(r.value) : '', styles: { halign: 'center' } },
        { content: r.huruf !== '-' ? r.huruf : '', styles: { halign: 'center' } },
      ]),
      [
        { content: 'B.', styles: { fontStyle: 'bold', halign: 'center' } },
        {
          content: ext.hardSkillTitle,
          colSpan: 3,
          styles: { fontStyle: 'bold', halign: 'left' },
        },
      ],
      ...ext.hardRows.map((r) => [
        { content: '', styles: { halign: 'center' } },
        { content: `    ${r.no}  ${r.label}`, styles: { halign: 'left' } },
        { content: r.value !== null ? String(r.value) : '', styles: { halign: 'center' } },
        { content: r.huruf !== '-' ? r.huruf : '', styles: { halign: 'center' } },
      ]),
    ];

    if (ext.hasSectionC) {
      extBody.push([
        { content: 'C.', styles: { fontStyle: 'bold', halign: 'center' } },
        {
          content: ext.sectionCTitle,
          colSpan: 3,
          styles: { fontStyle: 'bold', halign: 'left' },
        },
      ]);
      ext.sectionCRows.forEach((r) => {
        extBody.push([
          { content: '', styles: { halign: 'center' } },
          { content: `    ${r.no}  ${r.label}`, styles: { halign: 'left' } },
          { content: r.value !== null ? String(r.value) : '', styles: { halign: 'center' } },
          { content: r.huruf !== '-' ? r.huruf : '', styles: { halign: 'center' } },
        ]);
      });
    }

    ext.summaryRows.forEach((sr) => {
      extBody.push([
        { content: '', styles: { halign: 'center' } },
        { content: sr.label, styles: { fontStyle: 'bold', halign: 'center' } },
        { content: sr.angka, styles: { fontStyle: 'bold', halign: 'center' } },
        { content: sr.huruf, styles: { fontStyle: 'bold', halign: 'center' } },
      ]);
    });

    autoTable(doc, {
      startY: curY + 2.8,
      margin: { left: 46, right: 46, bottom: 8 },
      pageBreak: 'avoid',
      rowPageBreak: 'avoid',
      head: [
        [
          { content: 'No.', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' } },
          { content: 'Aspek Penilaian', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' } },
          { content: 'Nilai', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } },
        ],
        [
          { content: 'Angka', styles: { halign: 'center', fontStyle: 'bold' } },
          { content: 'Huruf', styles: { halign: 'center', fontStyle: 'bold' } },
        ],
      ],
      body: extBody as any,
      theme: 'grid',
      styles: {
        font: 'Times',
        fontSize: isDenseBack ? 7.4 : ext.hasSectionC ? 7.8 : 8.6,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        cellPadding: isDenseBack ? [0.55, 1.8] : ext.hasSectionC ? [0.75, 2] : [1.15, 2],
        minCellHeight: isDenseBack ? 3.5 : ext.hasSectionC ? 3.9 : 4.7,
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        lineWidth: 0.2,
        lineColor: [0, 0, 0],
        fontSize: isDenseBack ? 8.2 : 8.8,
        cellPadding: isDenseBack ? [0.6, 1.8] : [0.9, 2],
      },
      columnStyles: {
        0: { cellWidth: 14 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 32 },
        3: { cellWidth: 32 },
      },
    });

    const extTableEndY = (doc as any).lastAutoTable?.finalY ?? 150;
    const extFooterY = Math.min(163, extTableEndY + 8.5);
    const extKota = data.sekolah?.kota || '';
    const extTanggalTerbit =
      data.tanggal_terbit ||
      (extKota ? `${extKota}, ${formatTanggalIndonesia(new Date())}` : formatTanggalIndonesia(new Date()));
    const extBackSigners = options?.backSigners && options.backSigners.length > 0 ? options.backSigners : null;

    if (extBackSigners && extBackSigners.length >= 2) {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.2);
      doc.rect(46, extFooterY, 205, 5.2);
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.text(
        'Keterangan nilai:   90,00 - 100 = A (Sangat Baik)   |   80,00 - 89,99 = B (Baik)   |   70,00 - 79,99 = C (Cukup)   |   < 70,00 = D (Kurang)',
        pageWidth / 2,
        extFooterY + 3.6,
        { align: 'center' }
      );

      const signStartY = extFooterY + 8.5;
      const count = Math.min(extBackSigners.length, 4);
      const marginX = 46;
      const usableWidth = 205;
      const colWidth = usableWidth / count;
      const lineY = Math.min(196, signStartY + 18);

      extBackSigners.slice(0, 4).forEach((slot, idx) => {
        const cx = marginX + colWidth * idx + colWidth / 2;
        let hy = signStartY;
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7.8);
        if (slot.showTitimangsa) {
          doc.text(extTanggalTerbit, cx, hy, { align: 'center' });
          hy += 3.4;
        }
        if (slot.headerPrefix) {
          doc.text(slot.headerPrefix, cx, hy, { align: 'center' });
          hy += 3.4;
        }
        const roleLines = String(slot.roleTitle || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        roleLines.forEach((line, lIdx) => {
          doc.setFont('Helvetica', lIdx > 0 ? 'bold' : 'normal');
          let fSize = lIdx > 0 ? 7.4 : 7.8;
          doc.setFontSize(fSize);
          while (doc.getTextWidth(line) > colWidth - 6 && fSize > 5.5) {
            fSize -= 0.25;
            doc.setFontSize(fSize);
          }
          doc.text(line, cx, hy, { align: 'center' });
          hy += 3.4;
        });
        const effLineY = Math.min(196, Math.max(lineY, hy + 9));
        const halfLine = Math.min(30, Math.max(18, (colWidth - 8) / 2));
        doc.setLineWidth(0.25);
        doc.line(cx - halfLine, effLineY, cx + halfLine, effLineY);
        if (slot.personName && slot.personName.trim()) {
          doc.setFont('Helvetica', 'bold');
          let nSize = 7.8;
          doc.setFontSize(nSize);
          while (doc.getTextWidth(slot.personName) > colWidth - 6 && nSize > 5.8) {
            nSize -= 0.25;
            doc.setFontSize(nSize);
          }
          doc.text(slot.personName, cx, effLineY - 1.2, { align: 'center' });
        }
        const nipFormatted = formatNip(slot.nip);
        if (nipFormatted) {
          doc.setFont('Helvetica', 'normal');
          doc.setFontSize(7);
          doc.text(nipFormatted, cx, effLineY + 3.2, { align: 'center' });
        }
      });
      return;
    }

    doc.setFont('Helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.text('Keterangan nilai:', 54, extFooterY + 1.8);

    autoTable(doc, {
      startY: extFooterY + 3,
      margin: { left: 54, right: 175 },
      tableWidth: 68,
      theme: 'grid',
      head: [['No.', 'Rentang Nilai Angka', 'Huruf', 'Predikat']],
      body: ext.legendRows.map((lr) => [lr.no, lr.range, lr.huruf, lr.predikat]),
      styles: {
        font: 'Helvetica',
        fontSize: 6.8,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        cellPadding: [0.45, 1.1],
        halign: 'center',
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 26 },
        2: { cellWidth: 11 },
        3: { cellWidth: 23, halign: 'left' },
      },
    });

    const extPicNama =
      options?.picNama !== undefined
        ? options.picNama
        : mitra.penanggung_jawab_nama || mitra.instruktur_nama || '';
    const extPicJabatan =
      options?.picJabatan || 'Penanggung jawab perusahaan/Instansi/Dunia Usaha,';
    const sigRightX = 204;
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(extPicJabatan, sigRightX, extFooterY + 1.8, { align: 'center' });
    if (mitra.nama && mitra.nama.trim()) {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(mitra.nama.toUpperCase(), sigRightX, extFooterY + 6, { align: 'center' });
    }
    const sigLineY = Math.min(198, extFooterY + (isDenseBack ? 33 : 37));
    if (showPicName && extPicNama && extPicNama.trim().length > 0) {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8.5);
      const picNameW = doc.getTextWidth(extPicNama);
      doc.text(extPicNama, sigRightX, sigLineY - 1.5, { align: 'center' });
      doc.setLineWidth(0.3);
      doc.line(sigRightX - picNameW / 2, sigLineY - 0.5, sigRightX + picNameW / 2, sigLineY - 0.5);
    } else {
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text('....................................................................', sigRightX, sigLineY, { align: 'center' });
    }
    return;
  }
  const isComposite = data.assessment_mode === 'COMPOSITE';
  const isDudiSidang = data.assessment_mode === 'DUDI_SIDANG';
  const hasSchoolEval = isComposite || isDudiSidang;
  const wDudi = data.weight_dudi ?? 70;
  const wLaporan = data.weight_laporan ?? 15;
  const wSidang = data.weight_sidang ?? (isDudiSidang ? 30 : 15);

  const hardScores = [
    penilaian.hard_kompetensi_teknis ?? 0,
    penilaian.hard_sop_k3lh ?? 0,
    penilaian.hard_alur_bisnis ?? 0,
  ];
  const softScores = [
    penilaian.soft_kedisiplinan ?? 0,
    penilaian.soft_kerajinan_inisiatif ?? 0,
    penilaian.soft_kerjasama ?? 0,
    penilaian.soft_kejujuran ?? 0,
    penilaian.soft_tanggung_jawab ?? 0,
  ];
  const dudiScores = [...hardScores, ...softScores];
  const validDudiScores = dudiScores.filter((v) => typeof v === 'number' && !Number.isNaN(v) && v > 0);
  const dudiTotal = validDudiScores.reduce((acc, s) => acc + s, 0);
  const dudiAvg = validDudiScores.length > 0 ? dudiTotal / validDudiScores.length : 0;

  // Compute displayed nilai akhir
  let displayedNilaiAkhir: number;
  if (isComposite) {
    // Use stored nilai_akhir_pkl if available (already computed by backend with weights),
    // otherwise compute proportionally from whatever is available
    if (penilaian.nilai_akhir_pkl !== null && penilaian.nilai_akhir_pkl !== undefined) {
      displayedNilaiAkhir = penilaian.nilai_akhir_pkl;
    } else {
      let totalW = 0;
      let totalScore = 0;
      totalScore += dudiAvg * wDudi; totalW += wDudi;
      if (penilaian.nilai_laporan !== null && penilaian.nilai_laporan !== undefined) {
        totalScore += penilaian.nilai_laporan * wLaporan; totalW += wLaporan;
      }
      if (penilaian.nilai_sidang !== null && penilaian.nilai_sidang !== undefined) {
        totalScore += penilaian.nilai_sidang * wSidang; totalW += wSidang;
      }
      displayedNilaiAkhir = totalW > 0 ? totalScore / totalW : dudiAvg;
    }
  } else if (isDudiSidang) {
    if (penilaian.nilai_akhir_pkl !== null && penilaian.nilai_akhir_pkl !== undefined) {
      displayedNilaiAkhir = penilaian.nilai_akhir_pkl;
    } else {
      let totalW = 0;
      let totalScore = 0;
      totalScore += dudiAvg * wDudi; totalW += wDudi;
      if (penilaian.nilai_sidang !== null && penilaian.nilai_sidang !== undefined) {
        totalScore += penilaian.nilai_sidang * wSidang; totalW += wSidang;
      }
      displayedNilaiAkhir = totalW > 0 ? totalScore / totalW : dudiAvg;
    }
  } else {
    displayedNilaiAkhir = penilaian.nilai_akhir_pkl ?? dudiAvg;
  }

  const avgScoreFormatted = (Math.round(displayedNilaiAkhir * 100) / 100).toFixed(2).replace('.', ',');
  const finalPredikat = penilaian.predikat_pkl ? penilaian.predikat_pkl.toUpperCase() : getPredikatLabel(displayedNilaiAkhir);

  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(isComposite ? 11.5 : isDudiSidang ? 12 : 13);
  doc.text('DAFTAR NILAI PRAKTIK KERJA LAPANGAN', pageWidth / 2, isComposite ? 11.5 : isDudiSidang ? 13 : 17, { align: 'center' });

  let curY = hasSchoolEval ? 17.5 : 27;

  const fitTextSingleLine = (text: string, x: number, y: number, maxW: number, startSize: number) => {
    let size = startSize;
    doc.setFontSize(size);
    while (doc.getTextWidth(text) > maxW && size > 6) {
      size -= 0.3;
      doc.setFontSize(size);
    }
    doc.text(text, x, y);
  };

  if (hasSchoolEval) {
    // Identitas 2 Kolom Kompak saat Evaluasi Sekolah aktif agar menghemat ~14mm vertikal
    const rowGap = 4.2;
    doc.setFontSize(8.2);
    doc.setFont('Helvetica', 'normal');
    doc.text('Nama Siswa', 20, curY);
    doc.text(':', 52, curY);
    doc.setFont('Helvetica', 'bold');
    fitTextSingleLine(siswa.nama_siswa.toUpperCase(), 55, curY, 92, 8.2);

    doc.setFont('Helvetica', 'normal');
    doc.text('Konsentrasi Keahlian', 154, curY);
    doc.text(':', 194, curY);
    fitTextSingleLine(normalizedSiswa.jurusanNama || '-', 197, curY, 80, 8.2);

    curY += rowGap;
    doc.setFont('Helvetica', 'normal');
    doc.text('NIS / NISN', 20, curY);
    doc.text(':', 52, curY);
    fitTextSingleLine(siswa.nisn || siswa.nis || '-', 55, curY, 92, 8.2);

    doc.text('Perusahaan / Instansi', 154, curY);
    doc.text(':', 194, curY);
    doc.setFont('Helvetica', 'bold');
    fitTextSingleLine(mitra.nama.toUpperCase(), 197, curY, 80, 8.2);
  } else {
    const leftLabelX = 20;
    const leftColonX = 68;
    const leftValX = 71;
    const rowGap = 4.8;

    doc.setFontSize(9.5);
    doc.setFont('Helvetica', 'normal');
    doc.text('Nama', leftLabelX, curY);
    doc.text(':', leftColonX, curY);
    doc.setFont('Helvetica', 'bold');
    doc.text(siswa.nama_siswa.toUpperCase(), leftValX, curY);

    curY += rowGap;
    doc.setFont('Helvetica', 'normal');
    doc.text('Nomor Induk siswa', leftLabelX, curY);
    doc.text(':', leftColonX, curY);
    doc.text(siswa.nisn || siswa.nis || '-', leftValX, curY);

    curY += rowGap;
    doc.text('Konsentrasi Keahlian', leftLabelX, curY);
    doc.text(':', leftColonX, curY);
    doc.text(normalizedSiswa.jurusanNama, leftValX, curY);

    curY += rowGap;
    doc.text('Nama Perusahaan/Instansi', leftLabelX, curY);
    doc.text(':', leftColonX, curY);
    doc.setFont('Helvetica', 'bold');
    doc.text(mitra.nama.toUpperCase(), leftValX, curY);
  }

  // Build table body
  const tableBody: any[] = [
    [
      { content: 'A', styles: { fontStyle: 'bold', halign: 'center' } },
      { content: 'HARD SKILL', colSpan: 3, styles: { fontStyle: 'bold', halign: 'left' } }
    ],
    [
      { content: '1', styles: { halign: 'center' } },
      { content: 'Kompetensi Teknis', styles: { halign: 'left' } },
      { content: String(hardScores[0]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(hardScores[0]), styles: { halign: 'center' } }
    ],
    [
      { content: '2', styles: { halign: 'center' } },
      { content: 'Penerapan SOP dan K3LH', styles: { halign: 'left' } },
      { content: String(hardScores[1]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(hardScores[1]), styles: { halign: 'center' } }
    ],
    [
      { content: '3', styles: { halign: 'center' } },
      { content: 'Memahami Alur Bisnis', styles: { halign: 'left' } },
      { content: String(hardScores[2]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(hardScores[2]), styles: { halign: 'center' } }
    ],
    [
      { content: 'B', styles: { fontStyle: 'bold', halign: 'center' } },
      { content: 'SOFT SKILL', colSpan: 3, styles: { fontStyle: 'bold', halign: 'left' } }
    ],
    [
      { content: '1', styles: { halign: 'center' } },
      { content: 'Kedisiplinan', styles: { halign: 'left' } },
      { content: String(softScores[0]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(softScores[0]), styles: { halign: 'center' } }
    ],
    [
      { content: '2', styles: { halign: 'center' } },
      { content: 'Kerajinan, Inisiatif & Kreatifitas', styles: { halign: 'left' } },
      { content: String(softScores[1]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(softScores[1]), styles: { halign: 'center' } }
    ],
    [
      { content: '3', styles: { halign: 'center' } },
      { content: 'Kerjasama (Team Work)', styles: { halign: 'left' } },
      { content: String(softScores[2]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(softScores[2]), styles: { halign: 'center' } }
    ],
    [
      { content: '4', styles: { halign: 'center' } },
      { content: 'Kejujuran', styles: { halign: 'left' } },
      { content: String(softScores[3]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(softScores[3]), styles: { halign: 'center' } }
    ],
    [
      { content: '5', styles: { halign: 'center' } },
      { content: 'Tanggung Jawab', styles: { halign: 'left' } },
      { content: String(softScores[4]), styles: { halign: 'center' } },
      { content: getPredikatHuruf(softScores[4]), styles: { halign: 'center' } }
    ],
  ];

  const sidangAspectRows = buildSidangAspectRows(penilaian);
  const hasDetailedC = hasSchoolEval && sidangAspectRows.length > 0;

  if (hasSchoolEval) {
    // Section C – Ujian / Sidang Presentasi PKL (mengikuti pola A & B)
    const evalHeaderTitle = isComposite
      ? `EVALUASI SEKOLAH (LAPORAN ${wLaporan}% & SIDANG ${wSidang}%)`
      : `UJIAN / SIDANG PRESENTASI PKL (BOBOT ${wSidang}%)`;

    tableBody.push([
      { content: 'C', styles: { fontStyle: 'bold', halign: 'center' } },
      { content: evalHeaderTitle, colSpan: 3, styles: { fontStyle: 'bold', halign: 'left' } }
    ]);
    if (isComposite) {
      tableBody.push([
        { content: '1', styles: { halign: 'center' } },
        { content: `Laporan Praktik Kerja Lapangan (Bobot ${wLaporan}%)`, styles: { halign: 'left' } },
        { content: penilaian.nilai_laporan !== null && penilaian.nilai_laporan !== undefined ? String(penilaian.nilai_laporan) : '-', styles: { halign: 'center' } },
        { content: getPredikatHuruf(penilaian.nilai_laporan ?? null), styles: { halign: 'center' } }
      ]);
    }
    if (sidangAspectRows.length > 0) {
      sidangAspectRows.forEach((row, idx) => {
        tableBody.push([
          { content: isComposite ? String(idx + 2) : row.no, styles: { halign: 'center' } },
          { content: row.label, styles: { halign: 'left' } },
          { content: String(row.value), styles: { halign: 'center' } },
          { content: getPredikatHuruf(row.value), styles: { halign: 'center' } }
        ]);
      });
    } else {
      tableBody.push([
        { content: isComposite ? '2' : '1', styles: { halign: 'center' } },
        { content: 'Ujian / Sidang Presentasi PKL', styles: { halign: 'left' } },
        { content: penilaian.nilai_sidang !== null && penilaian.nilai_sidang !== undefined ? String(penilaian.nilai_sidang) : '-', styles: { halign: 'center' } },
        { content: getPredikatHuruf(penilaian.nilai_sidang ?? null), styles: { halign: 'center' } }
      ]);
    }
    tableBody.push([
      { content: 'Rata-rata Ujian / Sidang Presentasi PKL', colSpan: 2, styles: { fontStyle: 'bold', halign: 'right' } },
      { content: penilaian.nilai_sidang !== null && penilaian.nilai_sidang !== undefined ? String(penilaian.nilai_sidang) : '-', styles: { fontStyle: 'bold', halign: 'center' } },
      { content: getPredikatHuruf(penilaian.nilai_sidang ?? null), styles: { fontStyle: 'bold', halign: 'center' } }
    ]);
  } else {
    // DUDI_ONLY: tampilkan JUMLAH NILAI 8 aspek
    const dudiTotal8 = dudiScores.reduce((acc, s) => acc + s, 0);
    tableBody.push([
      { content: 'JUMLAH NILAI', colSpan: 2, styles: { fontStyle: 'bold', halign: 'center' } },
      { content: String(dudiTotal8), styles: { fontStyle: 'bold', halign: 'center' } },
      { content: '', styles: { halign: 'center' } }
    ]);
  }

  // Nilai Akhir Rata-Rata row always at the end
  tableBody.push([
    { content: 'NILAI AKHIR RATA-RATA', colSpan: 2, styles: { fontStyle: 'bold', halign: 'center' } },
    { content: avgScoreFormatted, styles: { fontStyle: 'bold', halign: 'center' } },
    { content: finalPredikat, styles: { fontStyle: 'bold', halign: 'center' } }
  ]);

  autoTable(doc, {
    startY: hasSchoolEval ? curY + 4 : curY + 5.5,
    margin: { left: 20, right: 20, bottom: 8 },
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    head: [
      [
        { content: 'NO.', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' } },
        { content: 'ASPEK PENILAIAN', rowSpan: 2, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' } },
        { content: 'NILAI', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } }
      ],
      [
        { content: 'ANGKA', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: 'HURUF', styles: { halign: 'center', fontStyle: 'bold' } }
      ]
    ],
    body: tableBody as any,
    theme: 'grid',
    styles: {
      font: 'Helvetica',
      fontSize: hasDetailedC ? (isComposite ? 7.0 : 7.4) : (isComposite ? 7.6 : isDudiSidang ? 8.0 : 8.5),
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: hasDetailedC ? (isComposite ? [0.75, 2] : [0.95, 2]) : (isComposite ? [1.0, 2] : isDudiSidang ? [1.3, 2] : [1.8, 2]),
      minCellHeight: hasDetailedC ? (isComposite ? 3.8 : 4.1) : (isComposite ? 4.3 : isDudiSidang ? 4.8 : 5.6),
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      lineWidth: 0.25,
      lineColor: [0, 0, 0],
      fontSize: hasDetailedC ? (isComposite ? 7.0 : 7.4) : (isComposite ? 7.6 : isDudiSidang ? 8.0 : 8.5),
      cellPadding: hasDetailedC ? (isComposite ? [0.75, 2] : [0.95, 2]) : (isComposite ? [1.0, 2] : isDudiSidang ? [1.3, 2] : [1.8, 2]),
    },
    columnStyles: {
      0: { cellWidth: 14 },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 28 },
      3: { cellWidth: 28 },
    },
  });

  const finalTableY = (doc as any).lastAutoTable?.finalY ?? (hasSchoolEval ? 130 : 145);
  const footerY = finalTableY + (hasSchoolEval ? 5 : 6);
  const kotaSekolah = data.sekolah?.kota || '';
  const tanggalTerbit =
    data.tanggal_terbit ||
    (kotaSekolah ? `${kotaSekolah}, ${formatTanggalIndonesia(new Date())}` : formatTanggalIndonesia(new Date()));
  const customBackSigners = options?.backSigners && options.backSigners.length > 0 ? options.backSigners : null;

  /**
   * Menggambar kotak/baris Keterangan Nilai standar.
   */
  const drawCompactLegendStrip = (yPos: number) => {
    doc.setFontSize(7.5);
    doc.setFont('Helvetica', 'bold');
    doc.text('Keterangan Nilai:', 20, yPos);
    doc.setFont('Helvetica', 'normal');
    doc.text(
      '90 - 100 = A (Amat Baik)   |   80 - 89 = B (Baik)   |   70 - 79 = C (Cukup Baik)   |   60 - 69 = D (Kurang Baik)',
      46,
      yPos
    );
  };

  const drawFullLegendBox = (yPos: number) => {
    const boxH = hasSchoolEval ? 28 : 32;
    doc.setLineWidth(0.25);
    doc.rect(20, yPos, 60, boxH);

    doc.setFontSize(hasSchoolEval ? 8 : 8.5);
    doc.setFont('Helvetica', 'normal');
    doc.text('Keterangan Nilai :', 22, yPos + (hasSchoolEval ? 4.5 : 5));

    const legY = yPos + (hasSchoolEval ? 9.5 : 10.5);
    const legGap = hasSchoolEval ? 4.4 : 5;
    doc.setFontSize(hasSchoolEval ? 7.5 : 8);
    doc.text('90 - 100', 23, legY);
    doc.text('A', 41, legY);
    doc.text('Amat Baik', 49, legY);

    doc.text('80 - 89', 23, legY + legGap);
    doc.text('B', 41, legY + legGap);
    doc.text('Baik', 49, legY + legGap);

    doc.text('70 - 79', 23, legY + legGap * 2);
    doc.text('C', 41, legY + legGap * 2);
    doc.text('Cukup Baik', 49, legY + legGap * 2);

    doc.text('60 - 69', 23, legY + legGap * 3);
    doc.text('D', 41, legY + legGap * 3);
    doc.text('Kurang Baik', 49, legY + legGap * 3);
  };

  /**
   * Menggambar 1 slot TTD halaman belakang secara proporsional agar teks tidak bertumpuk.
   */
  const drawBackSignerSlot = (
    slot: PdfBackSignerSlot,
    centerX: number,
    startY: number,
    lineY: number,
    maxColWidth: number,
    compactMode: boolean
  ) => {
    const baseFontSize = compactMode ? 8 : 8.8;
    let curHeaderY = startY;

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(baseFontSize);

    if (slot.showTitimangsa) {
      doc.text(tanggalTerbit, centerX, curHeaderY, { align: 'center' });
      curHeaderY += 4.2;
      if (slot.headerPrefix) {
        doc.text(slot.headerPrefix, centerX, curHeaderY, { align: 'center' });
        curHeaderY += 4.2;
      }
    } else if (slot.headerPrefix) {
      doc.text(slot.headerPrefix, centerX, curHeaderY, { align: 'center' });
      curHeaderY += 4.2;
    } else {
      curHeaderY += 4.2;
    }

    const roleLines = String(slot.roleTitle || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    roleLines.forEach((line, idx) => {
      let fontSize = idx > 0 ? baseFontSize - 0.5 : baseFontSize;
      doc.setFont('Helvetica', idx > 0 ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      while (doc.getTextWidth(line) > maxColWidth && fontSize > 5.5) {
        fontSize -= 0.3;
        doc.setFontSize(fontSize);
      }
      doc.text(line, centerX, curHeaderY, { align: 'center' });
      curHeaderY += 4.0;
    });

    const effectiveLineY = Math.min(198, Math.max(lineY, curHeaderY + 12));
    const halfLine = Math.min(36, Math.max(22, (maxColWidth - 8) / 2));
    doc.setLineWidth(0.3);
    doc.line(centerX - halfLine, effectiveLineY, centerX + halfLine, effectiveLineY);

    if (slot.personName && slot.personName.trim().length > 0) {
      let nameFontSize = baseFontSize;
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(nameFontSize);
      while (doc.getTextWidth(slot.personName) > maxColWidth && nameFontSize > 6) {
        nameFontSize -= 0.3;
        doc.setFontSize(nameFontSize);
      }
      doc.text(slot.personName, centerX, effectiveLineY - 1.5, { align: 'center' });
    }

    if (slot.nip && slot.nip.trim().length > 0) {
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(baseFontSize - 1);
      const cleanSlotNip = slot.nip.trim().replace(/^NIP\.\s*/i, 'NIP ');
      doc.text(cleanSlotNip, centerX, effectiveLineY + 3.8, { align: 'center' });
    }
  };

  if (customBackSigners && customBackSigners.length >= 2) {
    drawCompactLegendStrip(footerY + 1.5);
    const signStartY = footerY + 7;
    const count = Math.min(customBackSigners.length, 4);
    const marginX = 20;
    const usableWidth = pageWidth - marginX * 2;
    const colWidth = usableWidth / count;
    const lineY = Math.min(196, signStartY + (hasSchoolEval ? 23 : 27));
    const isCompact = count >= 3;

    customBackSigners.slice(0, 4).forEach((slot, idx) => {
      const centerX = marginX + colWidth * idx + colWidth / 2;
      drawBackSignerSlot(slot, centerX, signStartY, lineY, colWidth - 6, isCompact);
    });
    return;
  }

  // Tata letak 1 pihak (default DUDI atau 1 custom signer) dengan kotak Keterangan Nilai di kiri
  drawFullLegendBox(footerY);

  if (customBackSigners && customBackSigners.length === 1) {
    const lineY = Math.min(196, footerY + (hasSchoolEval ? 30 : 35));
    drawBackSignerSlot(customBackSigners[0], 230, footerY + 2, lineY, 92, false);
    return;
  }

  const picNama = options?.picNama !== undefined ? options.picNama : (mitra.penanggung_jawab_nama || mitra.instruktur_nama || '');
  const picJabatan = options?.picJabatan || (mitra.penanggung_jawab_nama ? (mitra.penanggung_jawab_jabatan || 'Pimpinan Perusahaan') : 'Instruktur / Pembimbing Lapangan');
  const headerTtd = mitra.penanggung_jawab_nama ? 'Penanggung Jawab Perusahaan / Instansi,' : 'Instruktur Lapangan,';

  // TTD Tunggal: Instruktur Lapangan / Penanggung Jawab Perusahaan (Area TTD lega, tidak terpotong)
  const picSigX = 230;
  const linePicY = Math.min(196, footerY + (hasSchoolEval ? 31 : 35));

  doc.setFontSize(9);
  doc.setFont('Helvetica', 'normal');
  doc.text(tanggalTerbit, picSigX, footerY + 2, { align: 'center' });
  doc.text(headerTtd, picSigX, footerY + 6.5, { align: 'center' });

  if (showDudiName) {
    doc.setFont('Helvetica', 'bold');
    const dudiNameText = `${mitra.nama},`;
    // Pastikan nama perusahaan selalu 1 baris (auto-shrink font jika teks panjang)
    let dudiFontSize = 8.5;
    doc.setFontSize(dudiFontSize);
    let nameW = doc.getTextWidth(dudiNameText);
    const maxAllowedWidth = 92;
    while (nameW > maxAllowedWidth && dudiFontSize > 5) {
      dudiFontSize -= 0.25;
      doc.setFontSize(dudiFontSize);
      nameW = doc.getTextWidth(dudiNameText);
    }
    doc.text(dudiNameText, picSigX, footerY + 11, { align: 'center' });
  }

  // Garis tanda tangan
  doc.setLineWidth(0.3);
  doc.line(picSigX - 38, linePicY, picSigX + 38, linePicY);

  // Di atas garis = NAMA (hanya dicetak jika opsi showPicName aktif dan nama ada)
  if (showPicName && picNama && picNama.trim().length > 0) {
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(picNama, picSigX, linePicY - 1.5, { align: 'center' });
  }

  // Di bawah garis = LABEL JABATAN
  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(picJabatan, picSigX, linePicY + 4, { align: 'center' });
};
export const generateSertifikatPdf = async (
  data: SertifikatPklPrintData,
  options?: {
    logoDaerahBase64?: string | null;
    logoSekolahBase64?: string | null;
    mode?: 'all' | 'front_only' | 'back_only';
    showDudiName?: boolean;
    showPicName?: boolean;
    picNama?: string;
    picJabatan?: string;
    frontSigners?: PdfBackSignerSlot[];
    backSigners?: PdfBackSignerSlot[];
    templateVariant?: 'CLASSIC_FORMAL' | 'CLASSIC_EXTENDED';
    showDefaultKop?: boolean;
    customIntroText?: string;
    customFooterNote?: string;
    periodeMulai?: string | Date | null;
    periodeSelesai?: string | Date | null;
  }
): Promise<jsPDF> => {
  const mode = options?.mode || 'all';
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4', // 297 x 210 mm
    compress: true, // Enable stream compression
  });

  let isFirstPage = true;

  // Optimize and downscale images to 300 DPI target resolution
  // Shrinks total PDF size from 26MB+ down to ~150KB while preserving high quality
  const [logoDaerahOpt, logoSekolahOpt, fotoSiswaOpt] = await Promise.all([
    options?.logoDaerahBase64 ? optimizeImageForPdf(options.logoDaerahBase64, 400) : Promise.resolve(null),
    options?.logoSekolahBase64 ? optimizeImageForPdf(options.logoSekolahBase64, 400) : Promise.resolve(null),
    data.siswa.foto ? optimizeImageForPdf(data.siswa.foto, 400) : Promise.resolve(null),
  ]);

  const resolvedFrontOptions = {
    ...options,
    logoDaerahBase64: logoDaerahOpt?.dataUrl || options?.logoDaerahBase64,
    logoSekolahBase64: logoSekolahOpt?.dataUrl || options?.logoSekolahBase64,
    logoDaerahAspect: logoDaerahOpt?.aspect,
    logoSekolahAspect: logoSekolahOpt?.aspect,
    fotoSiswaBase64: fotoSiswaOpt?.dataUrl || data.siswa.foto,
  };

  if (mode === 'all' || mode === 'front_only') {
    renderSertifikatFront(doc, data, resolvedFrontOptions);
    isFirstPage = false;
  }

  if (mode === 'all' || mode === 'back_only') {
    if (!isFirstPage) doc.addPage('a4', 'landscape');
    renderSertifikatBack(doc, data, { 
      showDudiName: options?.showDudiName,
      showPicName: options?.showPicName,
      picNama: options?.picNama,
      picJabatan: options?.picJabatan,
      backSigners: options?.backSigners,
      templateVariant: options?.templateVariant,
      periodeMulai: options?.periodeMulai,
      periodeSelesai: options?.periodeSelesai,
    });
  }

  return doc;
};

/**
 * Generate Sertifikat PKL 2 Halaman (Depan + Nilai Belakang) untuk 1 Siswa
 */
export const generateSertifikatSinglePdf = async (
  data: SertifikatPklPrintData,
  options?: {
    logoDaerahBase64?: string | null;
    logoSekolahBase64?: string | null;
    showDudiName?: boolean;
    showPicName?: boolean;
    picNama?: string;
    picJabatan?: string;
    frontSigners?: PdfBackSignerSlot[];
    backSigners?: PdfBackSignerSlot[];
    templateVariant?: 'CLASSIC_FORMAL' | 'CLASSIC_EXTENDED';
    showDefaultKop?: boolean;
    customIntroText?: string;
    customFooterNote?: string;
    periodeMulai?: string | Date | null;
    periodeSelesai?: string | Date | null;
  }
): Promise<{ blobUrl: string; filename: string }> => {
  const doc = await generateSertifikatPdf(data, {
    mode: 'all',
    logoDaerahBase64: options?.logoDaerahBase64,
    logoSekolahBase64: options?.logoSekolahBase64,
    showDudiName: options?.showDudiName ?? true,
    showPicName: options?.showPicName ?? true,
    picNama: options?.picNama,
    picJabatan: options?.picJabatan,
    frontSigners: options?.frontSigners,
    backSigners: options?.backSigners,
    templateVariant: options?.templateVariant,
    showDefaultKop: options?.showDefaultKop,
    customIntroText: options?.customIntroText,
    customFooterNote: options?.customFooterNote,
    periodeMulai: options?.periodeMulai,
    periodeSelesai: options?.periodeSelesai,
  });

  const cleanName = (data.siswa.nama_siswa || 'Siswa').replace(/\s+/g, '_');
  const filename = `SERTIFIKAT_PKL_${cleanName}.pdf`;
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, filename };
};

/**
 * Generate Sertifikat PKL Gabungan Sekelas (Batch Printing)
 * Setiap siswa mendapatkan 2 halaman (Halaman 1 Depan + Halaman 2 Nilai Belakang)
 */
export const generateSertifikatBatchPdf = async (
  list: SertifikatPklPrintData[],
  namaKelas = 'Kelas',
  onProgress?: (current: number, total: number, studentName: string) => void,
  options?: {
    logoDaerahBase64?: string | null;
    logoSekolahBase64?: string | null;
    showDudiName?: boolean;
    showPicName?: boolean;
    picNama?: string;
    picJabatan?: string;
    frontSigners?: PdfBackSignerSlot[];
    resolveFrontSigners?: (item: SertifikatPklPrintData) => PdfBackSignerSlot[];
    backSigners?: PdfBackSignerSlot[];
    resolveBackSigners?: (item: SertifikatPklPrintData) => PdfBackSignerSlot[];
    templateVariant?: 'CLASSIC_FORMAL' | 'CLASSIC_EXTENDED';
    showDefaultKop?: boolean;
    customIntroText?: string;
    customFooterNote?: string;
  }
): Promise<{ blobUrl: string; filename: string }> => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const [logoDaerahOpt, logoSekolahOpt] = await Promise.all([
    options?.logoDaerahBase64 ? optimizeImageForPdf(options.logoDaerahBase64, 400) : Promise.resolve(null),
    options?.logoSekolahBase64 ? optimizeImageForPdf(options.logoSekolahBase64, 400) : Promise.resolve(null),
  ]);

  for (let index = 0; index < list.length; index++) {
    const data = list[index];
    onProgress?.(index + 1, list.length, data.siswa?.nama_siswa || 'Siswa');

    const fotoSiswaOpt = data.siswa.foto ? await optimizeImageForPdf(data.siswa.foto, 400) : null;
    const resolvedFrontOptions = {
      logoDaerahBase64: logoDaerahOpt?.dataUrl || options?.logoDaerahBase64,
      logoSekolahBase64: logoSekolahOpt?.dataUrl || options?.logoSekolahBase64,
      logoDaerahAspect: logoDaerahOpt?.aspect,
      logoSekolahAspect: logoSekolahOpt?.aspect,
      fotoSiswaBase64: fotoSiswaOpt?.dataUrl || data.siswa.foto,
      templateVariant: options?.templateVariant,
      showDefaultKop: options?.showDefaultKop,
      customIntroText: options?.customIntroText,
      customFooterNote: options?.customFooterNote,
      periodeMulai: data.tanggal_mulai,
      periodeSelesai: data.tanggal_selesai,
      frontSigners: options?.resolveFrontSigners ? options.resolveFrontSigners(data) : options?.frontSigners,
    };

    if (index > 0) {
      doc.addPage('a4', 'landscape');
    }
    renderSertifikatFront(doc, data, resolvedFrontOptions);

    doc.addPage('a4', 'landscape');
    renderSertifikatBack(doc, data, { 
      showDudiName: options?.showDudiName ?? true,
      showPicName: options?.showPicName ?? true,
      picNama: options?.picNama,
      picJabatan: options?.picJabatan,
      backSigners: options?.resolveBackSigners ? options.resolveBackSigners(data) : options?.backSigners,
      templateVariant: options?.templateVariant,
      periodeMulai: data.tanggal_mulai,
      periodeSelesai: data.tanggal_selesai,
    });
  }

  const cleanKelas = namaKelas.replace(/\s+/g, '_');
  const filename = `SERTIFIKAT_PKL_GABUNGAN_${cleanKelas}.pdf`;
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, filename };
};
