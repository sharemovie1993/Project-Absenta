import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { normalizeStudentIdentity } from '@/utils/academic/academicIdentityNormalizer';

export interface SertifikatPklPrintData {
  nomor_sertifikat?: string;
  durasi_jp?: number | string;
  tanggal_terbit?: string;
  // Adaptive assessment config (from HubinSettings)
  assessment_mode?: 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';
  weight_dudi?: number;
  weight_laporan?: number;
  weight_sidang?: number;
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
}

export function buildSidangAspectRows(penilaian: SertifikatPklPrintData['penilaian']): SidangAspectRow[] {
  const items: Array<{ label: string; raw: number | null | undefined }> = [
    { label: 'Penguasaan Materi', raw: penilaian.sidang_materi },
    { label: 'Presentasi & Komunikasi', raw: penilaian.sidang_komunikasi },
    { label: 'Laporan / Portofolio PKL', raw: penilaian.sidang_portofolio },
    { label: 'Sikap & Etika', raw: penilaian.sidang_sikap },
  ];
  return items
    .filter((it) => it.raw !== null && it.raw !== undefined && !Number.isNaN(Number(it.raw)) && Number(it.raw) > 0)
    .map((it, idx) => ({
      no: String(idx + 1),
      label: it.label,
      value: Number(it.raw),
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
  }
) => {
  const pageWidth = 297;
  const namaSekolah = data.sekolah?.nama || 'SEKOLAH MENENGAH KEJURUAN NEGERI 1 PLERED';
  const alamatSekolah = data.sekolah?.alamat || 'Jl. Raya Rawasari Kec. Plered Kab. Purwakarta Telp. (0264) 7504001';
  const websiteSekolah = data.sekolah?.website || 'smknegeri1plered.sch.id';
  const emailSekolah = data.sekolah?.email || 'smkneple@gmail.com';
  const kotaSekolah = data.sekolah?.kota || 'Purwakarta';
  const kodePosSekolah = data.sekolah?.kode_pos || '41162';
  const kepalaSekolahNama = data.sekolah?.kepala_sekolah || '';
  const kepalaSekolahNip = data.sekolah?.nip_kepala || '';
  const nomorSertifikat = data.nomor_sertifikat || '-';

  const durasiJp = data.durasi_jp || '792';
  const tanggalTerbit = data.tanggal_terbit || `${kotaSekolah}, ${formatTanggalIndonesia(new Date())}`;

  const { siswa, mitra, penilaian } = data;
  const normalizedSiswa = normalizeStudentIdentity(siswa);

  const hardScores = [
    penilaian.hard_kompetensi_teknis ?? 88,
    penilaian.hard_sop_k3lh ?? 89,
    penilaian.hard_alur_bisnis ?? 87,
  ];
  const softScores = [
    penilaian.soft_kedisiplinan ?? 83,
    penilaian.soft_kerajinan_inisiatif ?? 84,
    penilaian.soft_kerjasama ?? 86,
    penilaian.soft_kejujuran ?? 88,
    penilaian.soft_tanggung_jawab ?? 85,
  ];
  const allScores = [...hardScores, ...softScores];
  const totalScore = allScores.reduce((acc, s) => acc + s, 0);
  const avgScore = totalScore / allScores.length;
  const finalPredikat = penilaian.predikat_pkl ? penilaian.predikat_pkl.toUpperCase() : getPredikatLabel(avgScore);

  // A. Kop Surat - Strictly synchronized with PrintHeader.tsx
  const kopStartY = 12;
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
  const rawLines = (data.sekolah?.print_header_lines && data.sekolah.print_header_lines.length > 0)
    ? data.sekolah.print_header_lines
    : [
        data.sekolah?.nama_dinas_atas || 'PEMERINTAH DAERAH PROVINSI JAWA BARAT',
        data.sekolah?.nama_dinas_bawah || 'DINAS PENDIDIKAN',
        data.sekolah?.nama_cabang_dinas || 'CABANG DINAS PENDIDIKAN WILAYAH IV',
        namaSekolah,
      ];

  const parsedHeaderLines = rawLines.map((line: any, idx: number) => {
    let textStr = '';
    let bold = true;
    let fontSize = 10;
    if (typeof line === 'object' && line !== null) {
      textStr = line.text || '';
      bold = line.bold !== false;
      fontSize = line.fontSize ? (line.fontSize * 0.9) : (idx === rawLines.length - 1 ? 12 : 10);
    } else {
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object' && 'text' in parsed) {
          textStr = parsed.text || '';
          bold = parsed.bold !== false;
          fontSize = parsed.fontSize ? (parsed.fontSize * 0.9) : (idx === rawLines.length - 1 ? 12 : 10);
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
    curKopY += (item.fontSize > 11 ? 5.2 : 4.2);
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
  const lineY = Math.max(kopStartY + maxBoxH + 2, curKopY + 1.5);
  doc.setLineWidth(0.8);
  doc.line(20, lineY, pageWidth - 20, lineY);
  doc.setLineWidth(0.2);
  doc.line(20, lineY + 0.8, pageWidth - 20, lineY + 0.8);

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

  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`NIP. ${kepalaSekolahNip}`, sigX, kepsekNameY + 5, { align: 'center' });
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
  }
) => {
  const showDudiName = options?.showDudiName ?? true;
  const showPicName = options?.showPicName ?? true;
  const pageWidth = 297;
  const { siswa, mitra, penilaian } = data;
  const normalizedSiswa = normalizeStudentIdentity(siswa);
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
  const kotaSekolah = data.sekolah?.kota || 'Purwakarta';
  const tanggalTerbit = data.tanggal_terbit || `${kotaSekolah}, 22 Desember 2025`;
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
      doc.text(slot.nip, centerX, effectiveLineY + 3.8, { align: 'center' });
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

  const picNama = options?.picNama !== undefined ? options.picNama : (mitra.instruktur_nama || mitra.penanggung_jawab_nama || '');
  const picJabatan = options?.picJabatan || (mitra.instruktur_nama ? 'Instruktur / Pembimbing Lapangan' : (mitra.penanggung_jawab_jabatan || 'Pimpinan Perusahaan'));
  const headerTtd = mitra.instruktur_nama ? 'Instruktur Lapangan,' : 'Penanggung Jawab Perusahaan / Instansi,';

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
    backSigners?: PdfBackSignerSlot[];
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
    backSigners?: PdfBackSignerSlot[];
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
    backSigners: options?.backSigners,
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
    backSigners?: PdfBackSignerSlot[];
    resolveBackSigners?: (item: SertifikatPklPrintData) => PdfBackSignerSlot[];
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
    });
  }

  const cleanKelas = namaKelas.replace(/\s+/g, '_');
  const filename = `SERTIFIKAT_PKL_GABUNGAN_${cleanKelas}.pdf`;
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, filename };
};
