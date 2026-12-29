import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Layers, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentModal,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { getSiswaList } from '@/api/academic/siswa.api';
import { normalizeStudentIdentity } from '@/utils/academic/academicIdentityNormalizer';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import type { Kelas, Siswa } from '@/types/academic';

type DaftarHadirTemplate = 'harian_12jam' | 'bulanan_31';

interface NormalizedAttendanceStudent {
  id: string;
  nis: string;
  nisn: string;
  nama: string;
  jk: string;
}

const normalizeStudentsForAttendance = (raw: Siswa[]): NormalizedAttendanceStudent[] =>
  [...raw]
    .sort((a, b) => (a.nama_siswa || '').localeCompare(b.nama_siswa || '', 'id'))
    .map((s) => {
      const norm = normalizeStudentIdentity(s as any);
      const rawJk = String(s.jenis_kelamin || '').trim().toUpperCase();
      const jkShort =
        rawJk === 'L' || rawJk.startsWith('LAKI') || rawJk === 'MALE'
          ? 'L'
          : rawJk === 'P' || rawJk.startsWith('PEREMPUAN') || rawJk === 'FEMALE'
            ? 'P'
            : '-';
      return {
        id: s.id,
        nis: norm.nis && norm.nis !== '-' ? norm.nis : s.nis || '-',
        nisn: norm.nisn && norm.nisn !== '-' ? norm.nisn : s.nisn || '-',
        nama: (norm.nama || s.nama_siswa || '').toUpperCase(),
        jk: jkShort,
      };
    });

const resolveKelasTingkat = (k: Kelas | null | undefined): string => {
  if (!k) return '';
  if (k.tingkat !== undefined && k.tingkat !== null && String(k.tingkat).trim() !== '') {
    return String(k.tingkat).trim();
  }
  const m = String(k.nama_kelas || '').trim().match(/^(XIII|XII|XI|X|13|12|11|10|9|8|7)\b/i);
  if (!m) return '';
  const tok = m[1].toUpperCase();
  if (tok === 'X') return '10';
  if (tok === 'XI') return '11';
  if (tok === 'XII') return '12';
  if (tok === 'XIII') return '13';
  return tok;
};

const resolveKelasJurusan = (k: Kelas | null | undefined): string =>
  (k?.Jurusan as any)?.nama ||
  (k?.Jurusan as any)?.nama_jurusan ||
  (k as any)?.ProgramKeahlian?.nama ||
  '-';

const parseKopHeaderLine = (raw: any): { text: string; fontSize?: number; bold?: boolean; italic?: boolean; underline?: boolean } | null => {
  if (!raw) return null;
  if (typeof raw === 'object') {
    const t = String(raw.text || '').trim();
    return t ? { text: t, fontSize: raw.fontSize, bold: raw.bold, italic: raw.italic, underline: raw.underline } : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  if (str.startsWith('{')) {
    try {
      const parsed = JSON.parse(str);
      if (parsed && typeof parsed === 'object') {
        const t = String(parsed.text || '').trim();
        return t ? { text: t, fontSize: parsed.fontSize, bold: parsed.bold, italic: parsed.italic, underline: parsed.underline } : null;
      }
    } catch {
      // fallback plain string
    }
  }
  return { text: str };
};

const resolveWaliKelasInfo = (kelasObj: Kelas | null): { nama: string; nip: string } => {
  const wk = (kelasObj as any)?.WaliKelas;
  const guru = Array.isArray(wk)
    ? wk[0]?.Guru || wk[0]
    : wk?.Guru || wk || (kelasObj as any)?.wali_kelas?.Guru || (kelasObj as any)?.wali_kelas;
  return {
    nama: guru?.nama_guru ? String(guru.nama_guru).trim() : '',
    nip: guru?.nip ? String(guru.nip).trim() : '',
  };
};

const makeUniqueExcelSheetName = (rawName: string, usedNames: Set<string>): string => {
  const cleaned = (rawName || 'Sheet')
    .replace(/[\\/*?:[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';
  let candidate = cleaned;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter++})`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
};

/**
 * Konversi data URI / URL gambar (termasuk SVG/WEBP) ke PNG base64 agar 100% didukung ExcelJS.
 */
const rasterizeLogoToPngBase64 = (src: string | null | undefined): Promise<string | null> =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    // Jika sudah PNG/JPEG data URI, tetap aman dipakai langsung
    if (/^data:image\/png;base64,/i.test(src)) {
      return resolve(src);
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 180;
        const canvas = document.createElement('canvas');
        const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
        canvas.width = ratio >= 1 ? size : Math.round(size * ratio);
        canvas.height = ratio >= 1 ? Math.round(size / ratio) : size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });

interface SiswaDaftarHadirModalProps {
  isOpen: boolean;
  onClose: () => void;
  kelasList: Kelas[];
  initialKelasId?: string;
  tahunPelajaranId?: string;
  tahunPelajaranLabel?: string;
  semesterId?: string;
  jurusanId?: string;
  statusFilter?: string;
}

const BULAN_LIST = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export const SiswaDaftarHadirModal: React.FC<SiswaDaftarHadirModalProps> = ({
  isOpen,
  onClose,
  kelasList,
  initialKelasId = '',
  tahunPelajaranId = '',
  tahunPelajaranLabel = '',
  semesterId = '',
  jurusanId = '',
  statusFilter = 'AKTIF',
}) => {
  const [selectedKelasId, setSelectedKelasId] = useState<string>(initialKelasId || kelasList[0]?.id || '');
  const [template, setTemplate] = useState<DaftarHadirTemplate>('harian_12jam');
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [showLogoDaerah, setShowLogoDaerah] = useState<boolean>(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState<boolean>(true);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [isExportingTingkat, setIsExportingTingkat] = useState<boolean>(false);

  const headerData = usePrintHeaderData();

  useEffect(() => {
    if (!isOpen) return;
    if (initialKelasId) {
      setSelectedKelasId(initialKelasId);
    } else if (!selectedKelasId && kelasList.length > 0) {
      setSelectedKelasId(kelasList[0].id);
    }
  }, [isOpen, initialKelasId, kelasList, selectedKelasId]);

  const selectedKelas = useMemo(
    () => kelasList.find((k) => k.id === selectedKelasId) || null,
    [kelasList, selectedKelasId]
  );

  const activeTingkat = useMemo(
    () => resolveKelasTingkat(selectedKelas) || resolveKelasTingkat(kelasList[0]),
    [selectedKelas, kelasList]
  );

  const kelasInActiveTingkat = useMemo(() => {
    if (!activeTingkat) return [];
    return kelasList
      .filter((k) => resolveKelasTingkat(k) === activeTingkat)
      .sort((a, b) =>
        (a.nama_kelas || '').localeCompare(b.nama_kelas || '', 'id', { numeric: true })
      );
  }, [kelasList, activeTingkat]);

  const { data: siswaRes, isLoading, isFetching } = useQuery({
    queryKey: [
      'siswa-daftar-hadir-print',
      selectedKelasId,
      statusFilter,
      tahunPelajaranId,
      semesterId,
      jurusanId,
    ],
    queryFn: () =>
      getSiswaList(
        1,
        250,
        '',
        selectedKelasId,
        statusFilter || 'AKTIF',
        '',
        '',
        '',
        jurusanId || '',
        tahunPelajaranId || '',
        semesterId || ''
      ),
    enabled: isOpen && Boolean(selectedKelasId),
    staleTime: 60 * 1000,
  });

  const normalizedStudents = useMemo(
    () => normalizeStudentsForAttendance(siswaRes?.data || []),
    [siswaRes]
  );

  const genderStats = useMemo(() => {
    let l = 0;
    let p = 0;
    for (const s of normalizedStudents) {
      if (s.jk === 'L') l++;
      else if (s.jk === 'P') p++;
    }
    return { lakiLaki: l, perempuan: p, total: normalizedStudents.length };
  }, [normalizedStudents]);

  const orientation: 'portrait' | 'landscape' = template === 'bulanan_31' ? 'landscape' : 'portrait';
  const kelasLabel = selectedKelas?.nama_kelas || 'Semua Kelas';
  const jurusanLabel = resolveKelasJurusan(selectedKelas);
  const tahunAjaranText =
    tahunPelajaranLabel ||
    `${selectedYear}/${selectedYear + 1}`;
  const bulanNama = BULAN_LIST[selectedMonth] || 'Januari';
  const schoolNameDisplay = headerData.tenantInfo?.name || 'Sekolah';

  /**
   * Menyiapkan logo Pemda & Sekolah ke dalam workbook ExcelJS (hanya 1x per workbook,
   * lalu ID gambarnya dipakai ulang di seluruh sheet agar ukuran file tetap ringkas).
   */
  const prepareWorkbookLogos = async (workbook: any) => {
    let logoDaerahImgId: number | null = null;
    let logoSekolahImgId: number | null = null;

    const daerahSrc =
      headerData.logoDaerahBase64 ||
      (headerData.tenantInfo?.logo_daerah_url
        ? resolveProfilePhotoUrl(headerData.tenantInfo.logo_daerah_url)
        : null);
    const sekolahSrc =
      headerData.logoSekolahBase64 ||
      (headerData.tenantInfo?.logo_url
        ? resolveProfilePhotoUrl(headerData.tenantInfo.logo_url)
        : null);

    const [daerahPng, sekolahPng] = await Promise.all([
      showLogoDaerah ? rasterizeLogoToPngBase64(daerahSrc) : Promise.resolve(null),
      showLogoSekolah ? rasterizeLogoToPngBase64(sekolahSrc) : Promise.resolve(null),
    ]);

    if (daerahPng) {
      logoDaerahImgId = workbook.addImage({ base64: daerahPng, extension: 'png' });
    }
    if (sekolahPng) {
      logoSekolahImgId = workbook.addImage({ base64: sekolahPng, extension: 'png' });
    }
    return { logoDaerahImgId, logoSekolahImgId };
  };

  /**
   * Merender 1 worksheet Daftar Hadir lengkap (Kop Surat + Logo Kiri/Kanan + Tabel Fixed Row + TTD).
   */
  const buildAttendanceWorksheet = (
    workbook: any,
    sheetName: string,
    kelasObj: Kelas | null,
    students: NormalizedAttendanceStudent[],
    logoDaerahImgId: number | null,
    logoSekolahImgId: number | null
  ) => {
    const isHarian = template === 'harian_12jam';
    const totalCols = isHarian ? 28 : 39;
    const kLabel = kelasObj?.nama_kelas || kelasLabel;
    const jLabel = resolveKelasJurusan(kelasObj);

    const ws = workbook.addWorksheet(sheetName, {
      pageSetup: {
        paperSize: 9, // A4
        orientation,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1, // Wajib muat 1 lembar A4 (hingga 46+ siswa)
        margins: { left: 0.28, right: 0.28, top: 0.25, bottom: 0.25, header: 0.1, footer: 0.1 },
      },
      views: [{ showGridLines: true }],
    });

    const thinBorder: any = {
      top: { style: 'thin', color: { argb: 'FF000000' } },
      left: { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF000000' } },
    };

    // Column widths terlebih dahulu supaya posisi anchor logo tepat
    ws.getColumn(1).width = 4.2;  // NO
    ws.getColumn(2).width = 12.5; // NIS
    ws.getColumn(3).width = 13.5; // NISN
    ws.getColumn(4).width = 29;   // NAMA SISWA
    if (isHarian) {
      for (let c = 5; c <= 28; c++) ws.getColumn(c).width = 3.0;
    } else {
      ws.getColumn(5).width = 4.5; // L/P
      for (let c = 6; c <= 36; c++) ws.getColumn(c).width = 2.85;
      for (let c = 37; c <= 39; c++) ws.getColumn(c).width = 4.0;
    }

    // =========================================================================
    // KOP SURAT RESMI + LOGO KIRI (PEMDA) & LOGO KANAN (SEKOLAH)
    // =========================================================================
    const info = headerData.tenantInfo || {};
    const parsedHeaderLines = Array.isArray(info.print_header_lines) && info.print_header_lines.length > 0
      ? info.print_header_lines.map(parseKopHeaderLine).filter((x): x is NonNullable<typeof x> => Boolean(x))
      : [
          info.nama_dinas_atas || 'PEMERINTAH DAERAH PROVINSI JAWA BARAT',
          info.nama_dinas_bawah || 'DINAS PENDIDIKAN',
          info.nama_cabang_dinas || '',
          info.name || 'SEKOLAH',
        ]
          .filter(Boolean)
          .map((t) => ({ text: t }));

    const kopStartCol = 3; // Sisakan ruang kiri untuk logo Pemda
    const kopEndCol = isHarian ? totalCols - 4 : totalCols - 5; // Sisakan ruang kanan untuk logo Sekolah

    let curRow = 1;
    parsedHeaderLines.forEach((line, idx) => {
      const isSchoolName = idx === parsedHeaderLines.length - 1;
      const excelSize = line.fontSize
        ? Math.max(9.5, Math.min(14, Math.round(line.fontSize * 0.78)))
        : isSchoolName
          ? 13
          : 10;
      ws.mergeCells(curRow, kopStartCol, curRow, kopEndCol);
      const cell = ws.getCell(curRow, kopStartCol);
      cell.value = line.text.toUpperCase();
      cell.font = {
        name: 'Arial',
        size: excelSize,
        bold: line.bold !== undefined ? Boolean(line.bold) : true,
        italic: Boolean(line.italic),
        underline: Boolean(line.underline),
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(curRow).height = isSchoolName ? 19 : 14.5;
      curRow++;
    });

    const alamatParts = [info.address, info.phone ? `Telp: ${info.phone}` : ''].filter(Boolean).join(' | ');
    if (alamatParts) {
      ws.mergeCells(curRow, kopStartCol, curRow, kopEndCol);
      const cell = ws.getCell(curRow, kopStartCol);
      cell.value = alamatParts;
      cell.font = { name: 'Arial', size: 8.5 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(curRow).height = 13;
      curRow++;
    }

    const webEmailParts = [
      info.website ? `Website: ${info.website}` : '',
      info.email ? `Email: ${info.email}` : '',
    ].filter(Boolean).join(' | ');
    if (webEmailParts) {
      ws.mergeCells(curRow, kopStartCol, curRow, kopEndCol);
      const cell = ws.getCell(curRow, kopStartCol);
      cell.value = webEmailParts;
      cell.font = { name: 'Arial', size: 8.5 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(curRow).height = 13;
      curRow++;
    }

    // Pastikan tinggi area Kop minimal 5 baris agar logo tidak menabrak garis pembatas
    while (curRow <= 6) {
      ws.getRow(curRow).height = 12;
      curRow++;
    }

    // Garis ganda pemisah Kop Surat
    const dividerRow = curRow - 1;
    for (let c = 1; c <= totalCols; c++) {
      ws.getCell(dividerRow, c).border = {
        bottom: { style: 'double', color: { argb: 'FF000000' } },
      };
    }

    // Sematkan Logo Pemda (Kiri) & Logo Sekolah (Kanan)
    if (logoDaerahImgId !== null) {
      ws.addImage(logoDaerahImgId, {
        tl: { col: 0.35, row: 0.25 },
        ext: { width: 64, height: 68 },
      });
    }
    if (logoSekolahImgId !== null) {
      ws.addImage(logoSekolahImgId, {
        tl: { col: isHarian ? totalCols - 3.6 : totalCols - 4.2, row: 0.25 },
        ext: { width: 66, height: 66 },
      });
    }

    // Spasi 1 baris setelah Kop
    ws.getRow(curRow).height = 6;
    curRow++;

    // =========================================================================
    // JUDUL DOKUMEN & METADATA KELAS
    // =========================================================================
    const docTitle = isHarian
      ? 'DAFTAR HADIR HARIAN SISWA'
      : `DAFTAR HADIR BULANAN SISWA — ${bulanNama.toUpperCase()} ${selectedYear}`;

    ws.mergeCells(curRow, 1, curRow, totalCols);
    const titleCell = ws.getCell(curRow, 1);
    titleCell.value = docTitle;
    titleCell.font = { name: 'Arial', size: 11, bold: true };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(curRow).height = 16;
    curRow++;

    ws.mergeCells(curRow, 1, curRow, totalCols);
    const tpCell = ws.getCell(curRow, 1);
    tpCell.value = `TAHUN PELAJARAN ${tahunAjaranText}`;
    tpCell.font = { name: 'Arial', size: 9.5, bold: true };
    tpCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(curRow).height = 14;
    curRow++;

    ws.getRow(curRow).height = 6;
    curRow++;

    ws.mergeCells(curRow, 1, curRow, 6);
    ws.getCell(curRow, 1).value = `Program Keahlian : ${jLabel}`;
    ws.getCell(curRow, 1).font = { name: 'Arial', size: 9, bold: true };
    ws.getRow(curRow).height = 14;
    curRow++;

    ws.mergeCells(curRow, 1, curRow, 6);
    ws.getCell(curRow, 1).value = `Tingkat/Konsentrasi Keahlian : ${kLabel}`;
    ws.getCell(curRow, 1).font = { name: 'Arial', size: 9, bold: true };
    ws.getRow(curRow).height = 14;
    curRow++;

    ws.getRow(curRow).height = 5;
    curRow++;

    // =========================================================================
    // HEADER TABEL
    // =========================================================================
    const headerStartRow = curRow;

    if (isHarian) {
      ws.mergeCells(headerStartRow, 1, headerStartRow + 2, 1);
      ws.mergeCells(headerStartRow, 2, headerStartRow + 2, 2);
      ws.mergeCells(headerStartRow, 3, headerStartRow + 2, 3);
      ws.mergeCells(headerStartRow, 4, headerStartRow + 2, 4);

      ws.getCell(headerStartRow, 1).value = 'NO';
      ws.getCell(headerStartRow, 2).value = 'NIS';
      ws.getCell(headerStartRow, 3).value = 'NISN';
      ws.getCell(headerStartRow, 4).value = 'NAMA SISWA';

      ws.mergeCells(headerStartRow, 5, headerStartRow, 16);
      ws.getCell(headerStartRow, 5).value = 'Hari / Tanggal :\n....................................................';
      ws.mergeCells(headerStartRow, 17, headerStartRow, 28);
      ws.getCell(headerStartRow, 17).value = 'Hari / Tanggal :\n....................................................';

      ws.mergeCells(headerStartRow + 1, 5, headerStartRow + 1, 16);
      ws.getCell(headerStartRow + 1, 5).value = 'JAM KE-';
      ws.mergeCells(headerStartRow + 1, 17, headerStartRow + 1, 28);
      ws.getCell(headerStartRow + 1, 17).value = 'JAM KE-';

      for (let i = 0; i < 12; i++) {
        ws.getCell(headerStartRow + 2, 5 + i).value = i + 1;
        ws.getCell(headerStartRow + 2, 17 + i).value = i + 1;
      }

      for (let r = headerStartRow; r <= headerStartRow + 2; r++) {
        ws.getRow(r).height = r === headerStartRow ? 26 : 15;
        for (let c = 1; c <= totalCols; c++) {
          const cell = ws.getCell(r, c);
          cell.font = { name: 'Arial', size: 8, bold: true };
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          cell.border = thinBorder;
        }
      }
      curRow = headerStartRow + 3;
    } else {
      ws.mergeCells(headerStartRow, 1, headerStartRow + 1, 1);
      ws.mergeCells(headerStartRow, 2, headerStartRow + 1, 2);
      ws.mergeCells(headerStartRow, 3, headerStartRow + 1, 3);
      ws.mergeCells(headerStartRow, 4, headerStartRow + 1, 4);
      ws.mergeCells(headerStartRow, 5, headerStartRow + 1, 5);

      ws.getCell(headerStartRow, 1).value = 'NO';
      ws.getCell(headerStartRow, 2).value = 'NIS';
      ws.getCell(headerStartRow, 3).value = 'NISN';
      ws.getCell(headerStartRow, 4).value = 'NAMA SISWA';
      ws.getCell(headerStartRow, 5).value = 'L/P';

      ws.mergeCells(headerStartRow, 6, headerStartRow, 36);
      ws.getCell(headerStartRow, 6).value = `TANGGAL (${bulanNama.toUpperCase()} ${selectedYear})`;
      ws.mergeCells(headerStartRow, 37, headerStartRow, 39);
      ws.getCell(headerStartRow, 37).value = 'REKAP';

      for (let d = 1; d <= 31; d++) {
        ws.getCell(headerStartRow + 1, 5 + d).value = d;
      }
      ws.getCell(headerStartRow + 1, 37).value = 'S';
      ws.getCell(headerStartRow + 1, 38).value = 'I';
      ws.getCell(headerStartRow + 1, 39).value = 'A';

      for (let r = headerStartRow; r <= headerStartRow + 1; r++) {
        ws.getRow(r).height = 18;
        for (let c = 1; c <= totalCols; c++) {
          const cell = ws.getCell(r, c);
          cell.font = { name: 'Arial', size: 8, bold: true };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = thinBorder;
        }
      }
      curRow = headerStartRow + 2;
    }

    // =========================================================================
    // BARIS DATA SISWA (FIXED ROW HEIGHT — AUTO-FIT 1 LEMBAR A4 HINGGA 46+ SISWA)
    // =========================================================================
    const excelRowHeight =
      students.length > 48 ? 11.5 : students.length > 42 ? 13 : students.length > 36 ? 14.5 : 16;
    const excelFontSize = students.length > 42 ? 7.5 : 8;
    let countL = 0;
    let countP = 0;
    students.forEach((s, idx) => {
      if (s.jk === 'L') countL++;
      else if (s.jk === 'P') countP++;

      ws.getRow(curRow).height = excelRowHeight;
      ws.getCell(curRow, 1).value = idx + 1;
      ws.getCell(curRow, 2).value = s.nis;
      ws.getCell(curRow, 3).value = s.nisn;
      ws.getCell(curRow, 4).value = s.nama;
      if (!isHarian) {
        ws.getCell(curRow, 5).value = s.jk;
      }

      for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(curRow, c);
        cell.font = { name: 'Arial', size: excelFontSize };
        cell.alignment = {
          horizontal: c === 4 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: false,
          shrinkToFit: c === 4,
        };
        cell.border = thinBorder;
      }
      curRow++;
    });

    // Baris penutup +++ (1:1 Cetak Berkas Akademik)
    if (isHarian) {
      ws.getRow(curRow).height = excelRowHeight;
      ws.getCell(curRow, 4).value = '+++';
      for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(curRow, c);
        cell.font = { name: 'Arial', size: excelFontSize, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder;
      }
      curRow++;
    }

    // Summary Row
    ws.mergeCells(curRow, 1, curRow, totalCols);
    const sumCell = ws.getCell(curRow, 1);
    sumCell.value = `Rekapitulasi Kelas ${kLabel}  —  Laki-laki: ${countL}  |  Perempuan: ${countP}  |  Total Siswa: ${students.length}`;
    sumCell.font = { name: 'Arial', size: 8.5, bold: true };
    sumCell.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getRow(curRow).height = 18;
    curRow += 2;

    // Blok Tanda Tangan (Kepala Sekolah & Wali Kelas)
    const kepsekNama = (headerData.rawSekolah as any)?.kepala_sekolah || '........................................';
    const kepsekNip = (headerData.rawSekolah as any)?.nip_kepala_sekolah || '';
    const walasInfo = resolveWaliKelasInfo(kelasObj);
    const walasNama = walasInfo.nama || '........................................';
    const walasNip = walasInfo.nip;

    const rightStart = isHarian ? 17 : 27;
    const kota = (headerData.rawSekolah as any)?.kabupaten_kota || (headerData.rawSekolah as any)?.kota || 'Purwakarta';

    ws.mergeCells(curRow, 2, curRow, 4);
    ws.getCell(curRow, 2).value = 'Mengetahui,';
    ws.getCell(curRow, 2).font = { name: 'Arial', size: 8.5 };

    ws.mergeCells(curRow, rightStart, curRow, totalCols);
    ws.getCell(curRow, rightStart).value = `${kota}, .............................. ${selectedYear}`;
    ws.getCell(curRow, rightStart).font = { name: 'Arial', size: 8.5 };

    ws.mergeCells(curRow + 1, 2, curRow + 1, 4);
    ws.getCell(curRow + 1, 2).value = 'Kepala Sekolah';
    ws.getCell(curRow + 1, 2).font = { name: 'Arial', size: 8.5 };

    ws.mergeCells(curRow + 1, rightStart, curRow + 1, totalCols);
    ws.getCell(curRow + 1, rightStart).value = `Wali Kelas ${kLabel}`;
    ws.getCell(curRow + 1, rightStart).font = { name: 'Arial', size: 8.5 };

    ws.mergeCells(curRow + 5, 2, curRow + 5, 4);
    ws.getCell(curRow + 5, 2).value = kepsekNama;
    ws.getCell(curRow + 5, 2).font = { name: 'Arial', size: 8.5, bold: true, underline: true };

    ws.mergeCells(curRow + 5, rightStart, curRow + 5, totalCols);
    ws.getCell(curRow + 5, rightStart).value = walasNama;
    ws.getCell(curRow + 5, rightStart).font = { name: 'Arial', size: 8.5, bold: true, underline: true };

    if (kepsekNip) {
      ws.mergeCells(curRow + 6, 2, curRow + 6, 4);
      ws.getCell(curRow + 6, 2).value = `NIP. ${kepsekNip}`;
      ws.getCell(curRow + 6, 2).font = { name: 'Arial', size: 8 };
    }
    if (walasNip) {
      ws.mergeCells(curRow + 6, rightStart, curRow + 6, totalCols);
      ws.getCell(curRow + 6, rightStart).value = `NIP. ${walasNip}`;
      ws.getCell(curRow + 6, rightStart).font = { name: 'Arial', size: 8 };
    }
  };

  const triggerExcelDownload = async (workbook: any, fileName: string) => {
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = async () => {
    if (!selectedKelasId || normalizedStudents.length === 0) {
      toast.error('Tidak ada data siswa untuk diekspor ke Excel.');
      return;
    }

    setIsExportingExcel(true);
    const toastId = toast.loading(`Menyiapkan Excel Daftar Hadir ${kelasLabel}...`);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = schoolNameDisplay;
      workbook.created = new Date();

      const { logoDaerahImgId, logoSekolahImgId } = await prepareWorkbookLogos(workbook);
      const usedNames = new Set<string>();
      const sheetName = makeUniqueExcelSheetName(kelasLabel, usedNames);

      buildAttendanceWorksheet(
        workbook,
        sheetName,
        selectedKelas,
        normalizedStudents,
        logoDaerahImgId,
        logoSekolahImgId
      );

      const safeKelas = kelasLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const fileName =
        template === 'harian_12jam'
          ? `Daftar_Hadir_Harian_${safeKelas}.xlsx`
          : `Daftar_Hadir_Bulanan_${safeKelas}_${bulanNama}_${selectedYear}.xlsx`;

      await triggerExcelDownload(workbook, fileName);
      toast.success(`Excel Daftar Hadir ${kelasLabel} berhasil diunduh!`, { id: toastId });
    } catch (err: any) {
      console.error('[Excel Daftar Hadir Error]:', err);
      toast.error(err?.message || 'Gagal mengekspor Excel.', { id: toastId });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportExcelPerTingkat = async () => {
    if (!activeTingkat || kelasInActiveTingkat.length === 0) {
      toast.error('Tidak ada kelas pada tingkat yang dipilih.');
      return;
    }

    setIsExportingTingkat(true);
    const totalKelas = kelasInActiveTingkat.length;
    const toastId = toast.loading(`Memuat data ${totalKelas} kelas Tingkat ${activeTingkat}...`);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = schoolNameDisplay;
      workbook.created = new Date();

      const { logoDaerahImgId, logoSekolahImgId } = await prepareWorkbookLogos(workbook);

      // Ambil siswa tiap kelas secara bertahap (chunk 5 paralel) agar cepat & aman untuk API
      const results: Array<{ kelas: Kelas; students: NormalizedAttendanceStudent[] }> = [];
      const chunkSize = 5;
      for (let i = 0; i < totalKelas; i += chunkSize) {
        const chunk = kelasInActiveTingkat.slice(i, i + chunkSize);
        toast.loading(
          `Memuat kelas ${Math.min(i + chunk.length, totalKelas)}/${totalKelas} (Tingkat ${activeTingkat})...`,
          { id: toastId }
        );
        const chunkRes = await Promise.all(
          chunk.map(async (k) => {
            const res = await getSiswaList(
              1,
              250,
              '',
              k.id,
              statusFilter || 'AKTIF',
              '',
              '',
              '',
              jurusanId || '',
              tahunPelajaranId || '',
              semesterId || ''
            );
            return {
              kelas: k,
              students: normalizeStudentsForAttendance(res?.data || []),
            };
          })
        );
        results.push(...chunkRes);
      }

      toast.loading(`Menyusun ${results.length} sheet Excel Tingkat ${activeTingkat}...`, { id: toastId });
      const usedNames = new Set<string>();
      for (const item of results) {
        const sheetName = makeUniqueExcelSheetName(item.kelas.nama_kelas, usedNames);
        buildAttendanceWorksheet(
          workbook,
          sheetName,
          item.kelas,
          item.students,
          logoDaerahImgId,
          logoSekolahImgId
        );
      }

      const fileName =
        template === 'harian_12jam'
          ? `Daftar_Hadir_Harian_Tingkat_${activeTingkat}.xlsx`
          : `Daftar_Hadir_Bulanan_Tingkat_${activeTingkat}_${bulanNama}_${selectedYear}.xlsx`;

      await triggerExcelDownload(workbook, fileName);
      toast.success(
        `Excel Tingkat ${activeTingkat} (${results.length} sheet kelas) berhasil diunduh!`,
        { id: toastId }
      );
    } catch (err: any) {
      console.error('[Excel Per Tingkat Error]:', err);
      toast.error(err?.message || 'Gagal mengekspor Excel per tingkat.', { id: toastId });
    } finally {
      setIsExportingTingkat(false);
    }
  };

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Cetak Daftar Hadir — ${kelasLabel}`}
      subtitle={`${template === 'harian_12jam' ? 'Format Harian (2 Hari × 12 Jam)' : `Format Bulanan (${bulanNama} ${selectedYear})`} • ${genderStats.total} Siswa`}
      orientation={orientation}
      size="5xl"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      documentId={`Daftar_Hadir_${kelasLabel.replace(/\s+/g, '_')}`}
      extraActions={
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isExportingExcel || isExportingTingkat || isLoading || normalizedStudents.length === 0}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            title={`Unduh Excel untuk kelas ${kelasLabel} saja`}
          >
            {isExportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>Excel Kelas</span>
          </button>

          {activeTingkat && kelasInActiveTingkat.length > 0 && (
            <button
              type="button"
              disabled={isExportingExcel || isExportingTingkat}
              onClick={handleExportExcelPerTingkat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              title={`Unduh 1 file Excel berisi ${kelasInActiveTingkat.length} sheet untuk semua kelas Tingkat ${activeTingkat}`}
            >
              {isExportingTingkat ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Layers className="w-3.5 h-3.5" />
              )}
              <span>Excel Tingkat {activeTingkat} ({kelasInActiveTingkat.length} Kelas)</span>
            </button>
          )}
        </div>
      }
      subHeader={
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-500">Kelas:</span>
              <select
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {kelasList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama_kelas} {k.tingkat ? `(Tingkat ${k.tingkat})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-500">Format:</span>
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value as DaftarHadirTemplate)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="harian_12jam">1. Daftar Hadir Harian (2 Hari × 12 Jam)</option>
                <option value="bulanan_31">2. Daftar Hadir Bulanan (Tgl 1–31 + S/I/A)</option>
              </select>
            </div>

            {template === 'bulanan_31' && (
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="h-8 px-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs"
                >
                  {BULAN_LIST.map((m, idx) => (
                    <option key={m} value={idx}>{m}</option>
                  ))}
                </select>
                <input
                  type="number"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value) || new Date().getFullYear())}
                  className="h-8 w-20 px-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs text-center"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 font-semibold">
            <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
              L: {genderStats.lakiLaki}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              P: {genderStats.perempuan}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              Total: {genderStats.total}
            </span>
          </div>
        </div>
      }
    >
      {isLoading || isFetching ? (
        <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span>Memuat daftar siswa kelas {kelasLabel}...</span>
        </div>
      ) : (() => {
        // Kalkulasi kepadatan presisi agar PASTI MUAT 1 LEMBAR A4 (hingga 46+ siswa)
        // A4 Portrait = 1123px (297mm), A4 Landscape = 794px (210mm) at 96 DPI
        const studentCount = normalizedStudents.length;
        const isDense = studentCount > 36;
        const isUltraDense = studentCount > 41;

        const rowHeightPx =
          template === 'harian_12jam'
            ? studentCount <= 36
              ? 17
              : studentCount <= 42
                ? 15
                : studentCount <= 48
                  ? 13.5
                  : Math.max(10.5, Math.floor(660 / Math.max(1, studentCount + 1)))
            : studentCount <= 28
              ? 16
              : studentCount <= 36
                ? 13.5
                : studentCount <= 46
                  ? Math.max(9.8, Math.floor((455 / Math.max(1, studentCount)) * 10) / 10)
                  : Math.max(8.5, Math.floor((450 / Math.max(1, studentCount)) * 10) / 10);

        const tableFontSize =
          template === 'harian_12jam'
            ? studentCount > 46
              ? '6.5px'
              : studentCount > 41
                ? '7px'
                : studentCount > 36
                  ? '7.5px'
                  : '8px'
            : studentCount > 40
              ? '6.5px'
              : studentCount > 32
                ? '7px'
                : '8px';

        const headerCellHeight = isUltraDense ? '12px' : '14px';
        const rowStyle: React.CSSProperties = {
          height: `${rowHeightPx}px`,
          maxHeight: `${rowHeightPx}px`,
          lineHeight: 1,
        };

        return (
          <PrintDocumentSheet
            orientation={orientation}
            pageNumber={1}
            totalPages={1}
            compactFooter={true}
            footerText={`Daftar Hadir ${kelasLabel} — ${schoolNameDisplay}`}
            className={orientation === 'portrait' ? '!px-7 !py-5' : '!px-7 !py-4'}
            style={{
              letterSpacing: 'normal',
              height: orientation === 'portrait' ? '1123px' : '794px',
              maxHeight: orientation === 'portrait' ? '1123px' : '794px',
              overflow: 'hidden',
            }}
          >
            <div className={isUltraDense ? '[&_.print-header]:!mb-1 [&_.print-header]:!pb-1' : ''}>
              <PrintHeader
                showLogoDaerah={showLogoDaerah}
                showLogoSekolah={showLogoSekolah}
              />
            </div>

            {/* Document Title */}
            <div
              className={`text-center ${isUltraDense ? 'mt-1 mb-1' : isDense ? 'mt-1.5 mb-1.5' : 'mt-2 mb-2.5'}`}
              style={{ letterSpacing: 'normal' }}
            >
              <h2 className={`${isUltraDense ? 'text-[11.5px]' : 'text-[13px]'} font-bold text-black uppercase leading-tight`}>
                {template === 'harian_12jam'
                  ? 'DAFTAR HADIR HARIAN SISWA'
                  : `DAFTAR HADIR BULANAN SISWA — ${bulanNama.toUpperCase()} ${selectedYear}`}
              </h2>
              <p className={`${isUltraDense ? 'text-[10px]' : 'text-[11px]'} font-bold text-black uppercase leading-tight`}>
                TAHUN PELAJARAN {tahunAjaranText}
              </p>
            </div>

            {/* Class Info Metadata (1:1 Cetak Berkas Akademik) */}
            <div className={`flex items-start justify-between ${isUltraDense ? 'text-[9px] mb-1' : 'text-[10px] mb-1.5'} text-black font-bold`}>
              <table className="border-collapse">
                <tbody>
                  <tr>
                    <td className="pr-3 py-0">Program Keahlian</td>
                    <td className="px-1">:</td>
                    <td>{jurusanLabel}</td>
                  </tr>
                  <tr>
                    <td className="pr-3 py-0">Tingkat/Konsentrasi Keahlian</td>
                    <td className="px-1">:</td>
                    <td>{kelasLabel}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Main Attendance Table */}
            {template === 'harian_12jam' ? (
              <table
                className="w-full border-collapse text-black"
                style={{ fontSize: tableFontSize, tableLayout: 'fixed', lineHeight: 1 }}
              >
                <colgroup>
                  <col style={{ width: '3.5%' }} />
                  <col style={{ width: '9.5%' }} />
                  <col style={{ width: '10.5%' }} />
                  <col style={{ width: '26.5%' }} />
                  {Array.from({ length: 24 }).map((_, i) => (
                    <col key={`col-j-${i}`} style={{ width: '2.0833%' }} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="bg-white">
                    <th rowSpan={3} className="border border-black text-center font-bold p-0.5 align-middle">NO</th>
                    <th rowSpan={3} className="border border-black text-center font-bold p-0.5 align-middle">NIS</th>
                    <th rowSpan={3} className="border border-black text-center font-bold p-0.5 align-middle">NISN</th>
                    <th rowSpan={3} className="border border-black text-left font-bold px-1.5 py-0.5 align-middle">NAMA SISWA</th>
                    <th colSpan={12} className="border border-black text-center font-bold py-0.5 px-1 leading-tight">
                      <div>Hari / Tanggal :</div>
                      <div className="mx-auto mt-0.5 mb-0.5 w-4/5 border-b border-dotted border-black" />
                    </th>
                    <th colSpan={12} className="border border-black text-center font-bold py-0.5 px-1 leading-tight">
                      <div>Hari / Tanggal :</div>
                      <div className="mx-auto mt-0.5 mb-0.5 w-4/5 border-b border-dotted border-black" />
                    </th>
                  </tr>
                  <tr className="bg-white">
                    <th colSpan={12} className="border border-black text-center font-bold py-0.5">JAM KE-</th>
                    <th colSpan={12} className="border border-black text-center font-bold py-0.5">JAM KE-</th>
                  </tr>
                  <tr className="bg-white">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <th key={`d1-${i}`} className="border border-black text-center font-bold p-0" style={{ height: headerCellHeight }}>
                        {i + 1}
                      </th>
                    ))}
                    {Array.from({ length: 12 }).map((_, i) => (
                      <th key={`d2-${i}`} className="border border-black text-center font-bold p-0" style={{ height: headerCellHeight }}>
                        {i + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {normalizedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={28} className="border border-black text-center py-4 text-slate-500">
                        Belum ada siswa terdaftar di kelas ini.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {normalizedStudents.map((s, idx) => (
                        <tr key={s.id} style={rowStyle}>
                          <td className="border border-black text-center p-0 align-middle whitespace-nowrap" style={rowStyle}>
                            {idx + 1}
                          </td>
                          <td className="border border-black text-center px-0.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={rowStyle}>
                            <div className="truncate leading-none">{s.nis}</div>
                          </td>
                          <td className="border border-black text-center px-0.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={rowStyle}>
                            <div className="truncate leading-none">{s.nisn}</div>
                          </td>
                          <td className="border border-black text-left px-1.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={rowStyle}>
                            <div className="truncate leading-none">{s.nama}</div>
                          </td>
                          {Array.from({ length: 24 }).map((_, i) => (
                            <td key={i} className="border border-black p-0" style={rowStyle} />
                          ))}
                        </tr>
                      ))}
                      <tr style={rowStyle}>
                        <td className="border border-black text-center p-0" style={rowStyle} />
                        <td className="border border-black text-center p-0" style={rowStyle} />
                        <td className="border border-black text-center p-0" style={rowStyle} />
                        <td className="border border-black text-center p-0 align-middle font-bold leading-none" style={rowStyle}>+++</td>
                        {Array.from({ length: 24 }).map((_, i) => (
                          <td key={`end-${i}`} className="border border-black p-0" style={rowStyle} />
                        ))}
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            ) : (
              <table
                className="w-full border-collapse text-black"
                style={{ fontSize: tableFontSize, tableLayout: 'fixed', lineHeight: 1 }}
              >
                <colgroup>
                  <col style={{ width: '2.5%' }} />
                  <col style={{ width: '7.5%' }} />
                  <col style={{ width: '21.5%' }} />
                  <col style={{ width: '2.5%' }} />
                  {Array.from({ length: 31 }).map((_, i) => (
                    <col key={`col-t-${i}`} style={{ width: '1.9%' }} />
                  ))}
                  <col style={{ width: '2.36%' }} />
                  <col style={{ width: '2.37%' }} />
                  <col style={{ width: '2.37%' }} />
                </colgroup>
                <thead>
                  <tr className="bg-white">
                    <th rowSpan={2} className="border border-black text-center font-bold p-0.5 align-middle">NO</th>
                    <th rowSpan={2} className="border border-black text-center font-bold p-0.5 align-middle">NIS</th>
                    <th rowSpan={2} className="border border-black text-left font-bold px-1.5 py-0.5 align-middle">NAMA SISWA</th>
                    <th rowSpan={2} className="border border-black text-center font-bold p-0.5 align-middle">L/P</th>
                    <th colSpan={31} className="border border-black text-center font-bold py-0.5">
                      TANGGAL ({bulanNama.toUpperCase()} {selectedYear})
                    </th>
                    <th colSpan={3} className="border border-black text-center font-bold py-0.5">REKAP</th>
                  </tr>
                  <tr className="bg-white">
                    {Array.from({ length: 31 }).map((_, i) => (
                      <th key={`t-${i}`} className="border border-black text-center font-bold p-0" style={{ height: headerCellHeight }}>
                        {i + 1}
                      </th>
                    ))}
                    <th className="border border-black text-center font-bold p-0" style={{ height: headerCellHeight }}>S</th>
                    <th className="border border-black text-center font-bold p-0" style={{ height: headerCellHeight }}>I</th>
                    <th className="border border-black text-center font-bold p-0" style={{ height: headerCellHeight }}>A</th>
                  </tr>
                </thead>
                <tbody>
                  {normalizedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={38} className="border border-black text-center py-4 text-slate-500">
                        Belum ada siswa terdaftar di kelas ini.
                      </td>
                    </tr>
                  ) : (
                    normalizedStudents.map((s, idx) => (
                      <tr key={s.id} style={rowStyle}>
                        <td className="border border-black text-center p-0 align-middle whitespace-nowrap" style={rowStyle}>
                          {idx + 1}
                        </td>
                        <td className="border border-black text-center px-0.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={rowStyle}>
                          <div className="truncate leading-none">{s.nis}</div>
                        </td>
                        <td className="border border-black text-left px-1.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={rowStyle}>
                          <div className="truncate leading-none">{s.nama}</div>
                        </td>
                        <td className="border border-black text-center p-0 align-middle font-semibold whitespace-nowrap" style={rowStyle}>
                          {s.jk}
                        </td>
                        {Array.from({ length: 34 }).map((_, i) => (
                          <td key={i} className="border border-black p-0" style={rowStyle} />
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* Legend & Signatures (SSOT UniversalDocumentSignatures) */}
            <div className={`${isUltraDense ? 'mt-1 text-[7.5px]' : 'mt-1.5 text-[8.5px]'} text-slate-700 flex items-center justify-between leading-tight`}>
              <span>Keterangan: <strong>H</strong> = Hadir &nbsp;|&nbsp; <strong>S</strong> = Sakit &nbsp;|&nbsp; <strong>I</strong> = Izin &nbsp;|&nbsp; <strong>A</strong> = Alpha</span>
              <span>Laki-laki: <strong>{genderStats.lakiLaki}</strong> • Perempuan: <strong>{genderStats.perempuan}</strong> • Total: <strong>{genderStats.total}</strong></span>
            </div>

            <div className={isUltraDense ? 'mt-1.5 text-[9px] [&_div.h-16]:!h-9 [&_div.h-20]:!h-10 [&_div.mt-8]:!mt-2 [&_div.mt-6]:!mt-1.5' : 'mt-2'}>
              <UniversalDocumentSignatures
                layout="dual_walas_kepsek"
                kelasId={selectedKelasId}
                tahunPelajaranId={tahunPelajaranId || undefined}
                semesterId={semesterId || undefined}
              />
            </div>
          </PrintDocumentSheet>
        );
      })()}
    </UniversalDocumentModal>
  );
};
