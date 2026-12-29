import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentModal,
  UniversalDocumentSignatures,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { getKelasList } from '@/api/academic/kelas.api';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import type { Kelas } from '@/types/academic';

interface KelasRekapPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  jurusanId?: string;
  jurusanNama?: string;
  guruId?: string;
  activeTahunPelajaran?: string;
}

const rasterizeLogoToPngBase64 = (src: string | null | undefined): Promise<string | null> =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    if (/^data:image\/png;base64,/i.test(src)) return resolve(src);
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

const toRoman = (num: number): string => {
  const map: Record<number, string> = { 10: 'X', 11: 'XI', 12: 'XII', 13: 'XIII', 7: 'VII', 8: 'VIII', 9: 'IX' };
  return map[num] || String(num);
};

export const KelasRekapPrintModal: React.FC<KelasRekapPrintModalProps> = ({
  isOpen,
  onClose,
  jurusanId = '',
  jurusanNama = '',
  guruId = '',
  activeTahunPelajaran = '',
}) => {
  const [filterTingkat, setFilterTingkat] = useState<string>('');
  const [onlyActive, setOnlyActive] = useState<boolean>(true);
  const [showLogoDaerah, setShowLogoDaerah] = useState<boolean>(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState<boolean>(true);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);

  const headerData = usePrintHeaderData();
  const schoolNameDisplay = headerData.tenantInfo?.name || 'Sekolah';

  const { data: kelasRes, isLoading, isFetching } = useQuery({
    queryKey: ['kelas-rekap-print-all', jurusanId, guruId, onlyActive],
    queryFn: () =>
      getKelasList(
        1,
        1000,
        '',
        '',
        jurusanId || '',
        guruId || '',
        onlyActive ? 'true' : ''
      ),
    enabled: isOpen,
    staleTime: 60 * 1000,
  });

  const allKelas: Kelas[] = useMemo(() => {
    const raw = kelasRes?.data || [];
    return [...raw].sort((a, b) => {
      if (Number(a.tingkat) !== Number(b.tingkat)) return Number(a.tingkat) - Number(b.tingkat);
      return (a.nama_kelas || '').localeCompare(b.nama_kelas || '', 'id', { numeric: true });
    });
  }, [kelasRes]);

  const availableTingkat = useMemo(() => {
    const set = new Set<number>();
    allKelas.forEach((k) => {
      if (k.tingkat) set.add(Number(k.tingkat));
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [allKelas]);

  const filteredKelas = useMemo(() => {
    if (!filterTingkat) return allKelas;
    return allKelas.filter((k) => String(k.tingkat) === filterTingkat);
  }, [allKelas, filterTingkat]);

  const groupedByTingkat = useMemo(() => {
    const groups: Array<{
      tingkat: number;
      items: Kelas[];
      rombel: number;
      laki: number;
      perempuan: number;
      total: number;
    }> = [];
    const map = new Map<number, Kelas[]>();
    filteredKelas.forEach((k) => {
      const t = Number(k.tingkat) || 0;
      if (!map.has(t)) map.set(t, []);
      map.get(t)!.push(k);
    });
    Array.from(map.keys())
      .sort((a, b) => a - b)
      .forEach((t) => {
        const items = map.get(t)!;
        let laki = 0;
        let perempuan = 0;
        let total = 0;
        items.forEach((k) => {
          const l = k.gender_counts?.laki_laki ?? 0;
          const p = k.gender_counts?.perempuan ?? 0;
          const tot = k.gender_counts?.total ?? k._count?.Siswa ?? (l + p);
          laki += l;
          perempuan += p;
          total += tot;
        });
        groups.push({ tingkat: t, items, rombel: items.length, laki, perempuan, total });
      });
    return groups;
  }, [filteredKelas]);

  const groupedByJurusan = useMemo(() => {
    const map = new Map<string, { nama: string; rombel: number; laki: number; perempuan: number; total: number }>();
    filteredKelas.forEach((k) => {
      const jNama = k.Jurusan?.nama || k.nama_jurusan || 'Umum';
      const entry = map.get(jNama) || { nama: jNama, rombel: 0, laki: 0, perempuan: 0, total: 0 };
      const l = k.gender_counts?.laki_laki ?? 0;
      const p = k.gender_counts?.perempuan ?? 0;
      const tot = k.gender_counts?.total ?? k._count?.Siswa ?? (l + p);
      entry.rombel += 1;
      entry.laki += l;
      entry.perempuan += p;
      entry.total += tot;
      map.set(jNama, entry);
    });
    return Array.from(map.values()).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [filteredKelas]);

  const grandTotals = useMemo(() => {
    let laki = 0;
    let perempuan = 0;
    let total = 0;
    groupedByTingkat.forEach((g) => {
      laki += g.laki;
      perempuan += g.perempuan;
      total += g.total;
    });
    return { rombel: filteredKelas.length, laki, perempuan, total };
  }, [groupedByTingkat, filteredKelas.length]);

  const tahunAjaranLabel = activeTahunPelajaran || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`;
  const scopeSubtitle = jurusanNama
    ? `Jurusan ${jurusanNama}`
    : filterTingkat
      ? `Tingkat ${toRoman(Number(filterTingkat))} (${filterTingkat})`
      : 'Seluruh Tingkat';

  const handleExportExcel = async () => {
    if (filteredKelas.length === 0) {
      toast.error('Tidak ada data kelas untuk diekspor.');
      return;
    }

    setIsExportingExcel(true);
    const toastId = toast.loading('Menyiapkan Excel Rekapitulasi Kelas...');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = schoolNameDisplay;
      workbook.created = new Date();

      // Siapkan logo Pemda & Sekolah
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

      const logoDaerahImgId = daerahPng ? workbook.addImage({ base64: daerahPng, extension: 'png' }) : null;
      const logoSekolahImgId = sekolahPng ? workbook.addImage({ base64: sekolahPng, extension: 'png' }) : null;

      const thinBorder: any = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } },
      };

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

      const renderKop = (ws: any, totalCols: number) => {
        let curRow = 1;
        parsedHeaderLines.forEach((line, idx) => {
          const isSchoolName = idx === parsedHeaderLines.length - 1;
          const excelSize = line.fontSize
            ? Math.max(9.5, Math.min(14, Math.round(line.fontSize * 0.78)))
            : isSchoolName
              ? 13
              : 10;
          ws.mergeCells(curRow, 2, curRow, totalCols - 1);
          const cell = ws.getCell(curRow, 2);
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
          ws.mergeCells(curRow, 2, curRow, totalCols - 1);
          const cell = ws.getCell(curRow, 2);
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
          ws.mergeCells(curRow, 2, curRow, totalCols - 1);
          const cell = ws.getCell(curRow, 2);
          cell.value = webEmailParts;
          cell.font = { name: 'Arial', size: 8.5 };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          ws.getRow(curRow).height = 13;
          curRow++;
        }

        while (curRow <= 6) {
          ws.getRow(curRow).height = 12;
          curRow++;
        }

        const dividerRow = curRow - 1;
        for (let c = 1; c <= totalCols; c++) {
          ws.getCell(dividerRow, c).border = {
            bottom: { style: 'double', color: { argb: 'FF000000' } },
          };
        }

        if (logoDaerahImgId !== null) {
          ws.addImage(logoDaerahImgId, { tl: { col: 0.25, row: 0.2 }, ext: { width: 62, height: 66 } });
        }
        if (logoSekolahImgId !== null) {
          ws.addImage(logoSekolahImgId, { tl: { col: totalCols - 1.15, row: 0.2 }, ext: { width: 64, height: 64 } });
        }

        return curRow + 1;
      };

      // =======================================================================
      // SHEET 1: REKAP PER KELAS
      // =======================================================================
      const ws1 = workbook.addWorksheet('Rekap Per Kelas', {
        pageSetup: {
          paperSize: 9,
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
        },
      });

      const cols1 = 9;
      ws1.getColumn(1).width = 5;   // NO
      ws1.getColumn(2).width = 16;  // NAMA KELAS
      ws1.getColumn(3).width = 10;  // TINGKAT
      ws1.getColumn(4).width = 24;  // JURUSAN
      ws1.getColumn(5).width = 28;  // WALI KELAS
      ws1.getColumn(6).width = 8;   // L
      ws1.getColumn(7).width = 8;   // P
      ws1.getColumn(8).width = 10;  // JUMLAH
      ws1.getColumn(9).width = 11;  // STATUS

      let r = renderKop(ws1, cols1);

      ws1.mergeCells(r, 1, r, cols1);
      ws1.getCell(r, 1).value = 'REKAPITULASI DATA KELAS & JUMLAH SISWA';
      ws1.getCell(r, 1).font = { name: 'Arial', size: 11, bold: true };
      ws1.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws1.getRow(r).height = 17;
      r++;

      ws1.mergeCells(r, 1, r, cols1);
      ws1.getCell(r, 1).value = `TAHUN PELAJARAN ${tahunAjaranLabel} — ${scopeSubtitle.toUpperCase()}`;
      ws1.getCell(r, 1).font = { name: 'Arial', size: 9.5, bold: true };
      ws1.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws1.getRow(r).height = 15;
      r += 2;

      const headers1 = ['NO', 'NAMA KELAS', 'TINGKAT', 'JURUSAN', 'WALI KELAS', 'L', 'P', 'JUMLAH', 'STATUS'];
      ws1.getRow(r).height = 20;
      headers1.forEach((h, i) => {
        const cell = ws1.getCell(r, i + 1);
        cell.value = h;
        cell.font = { name: 'Arial', size: 8.5, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.border = thinBorder;
      });
      r++;

      let no = 1;
      groupedByTingkat.forEach((group) => {
        group.items.forEach((k) => {
          const l = k.gender_counts?.laki_laki ?? 0;
          const p = k.gender_counts?.perempuan ?? 0;
          const tot = k.gender_counts?.total ?? k._count?.Siswa ?? (l + p);
          const walas = (k.WaliKelas as any)?.[0]?.Guru?.nama_guru || '-';

          ws1.getRow(r).height = 17;
          ws1.getCell(r, 1).value = no++;
          ws1.getCell(r, 2).value = k.nama_kelas;
          ws1.getCell(r, 3).value = `Tingkat ${k.tingkat}`;
          ws1.getCell(r, 4).value = k.Jurusan?.nama || k.nama_jurusan || 'Umum';
          ws1.getCell(r, 5).value = walas;
          ws1.getCell(r, 6).value = l;
          ws1.getCell(r, 7).value = p;
          ws1.getCell(r, 8).value = tot;
          ws1.getCell(r, 9).value = k.is_active ? 'Aktif' : 'Nonaktif';

          for (let c = 1; c <= cols1; c++) {
            const cell = ws1.getCell(r, c);
            cell.font = { name: 'Arial', size: 8.5, bold: c === 8 };
            cell.alignment = {
              horizontal: c === 2 || c === 4 || c === 5 ? 'left' : 'center',
              vertical: 'middle',
              wrapText: false,
            };
            cell.border = thinBorder;
          }
          r++;
        });

        // Subtotal per Tingkat
        ws1.getRow(r).height = 18;
        ws1.mergeCells(r, 1, r, 5);
        ws1.getCell(r, 1).value = `Subtotal Tingkat ${toRoman(group.tingkat)} (${group.rombel} Rombel)`;
        ws1.getCell(r, 6).value = group.laki;
        ws1.getCell(r, 7).value = group.perempuan;
        ws1.getCell(r, 8).value = group.total;
        ws1.getCell(r, 9).value = '';
        for (let c = 1; c <= cols1; c++) {
          const cell = ws1.getCell(r, c);
          cell.font = { name: 'Arial', size: 8.5, bold: true };
          cell.alignment = { horizontal: c === 1 ? 'right' : 'center', vertical: 'middle' };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
          cell.border = thinBorder;
        }
        r++;
      });

      // Grand Total
      ws1.getRow(r).height = 20;
      ws1.mergeCells(r, 1, r, 5);
      ws1.getCell(r, 1).value = `TOTAL KESELURUHAN (${grandTotals.rombel} Rombel)`;
      ws1.getCell(r, 6).value = grandTotals.laki;
      ws1.getCell(r, 7).value = grandTotals.perempuan;
      ws1.getCell(r, 8).value = grandTotals.total;
      ws1.getCell(r, 9).value = '';
      for (let c = 1; c <= cols1; c++) {
        const cell = ws1.getCell(r, c);
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.alignment = { horizontal: c === 1 ? 'right' : 'center', vertical: 'middle' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.border = thinBorder;
      }
      r += 2;

      // Blok Tanda Tangan Kepala Sekolah
      const kepsekNama = (headerData.rawSekolah as any)?.kepala_sekolah || '........................................';
      const kepsekNip = (headerData.rawSekolah as any)?.nip_kepala_sekolah || '';
      ws1.mergeCells(r, 6, r, 9);
      ws1.getCell(r, 6).value = 'Mengetahui,';
      ws1.getCell(r, 6).font = { name: 'Arial', size: 8.5 };
      ws1.mergeCells(r + 1, 6, r + 1, 9);
      ws1.getCell(r + 1, 6).value = 'Kepala Sekolah';
      ws1.getCell(r + 1, 6).font = { name: 'Arial', size: 8.5 };
      ws1.mergeCells(r + 5, 6, r + 5, 9);
      ws1.getCell(r + 5, 6).value = kepsekNama;
      ws1.getCell(r + 5, 6).font = { name: 'Arial', size: 8.5, bold: true, underline: true };
      if (kepsekNip) {
        ws1.mergeCells(r + 6, 6, r + 6, 9);
        ws1.getCell(r + 6, 6).value = `NIP. ${kepsekNip}`;
        ws1.getCell(r + 6, 6).font = { name: 'Arial', size: 8 };
      }

      // =======================================================================
      // SHEET 2: RINGKASAN PER TINGKAT & JURUSAN
      // =======================================================================
      const ws2 = workbook.addWorksheet('Ringkasan Tingkat & Jurusan', {
        pageSetup: {
          paperSize: 9,
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 1,
          margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
        },
      });

      const cols2 = 6;
      ws2.getColumn(1).width = 6;
      ws2.getColumn(2).width = 32;
      ws2.getColumn(3).width = 14;
      ws2.getColumn(4).width = 14;
      ws2.getColumn(5).width = 14;
      ws2.getColumn(6).width = 14;

      let r2 = renderKop(ws2, cols2);
      ws2.mergeCells(r2, 1, r2, cols2);
      ws2.getCell(r2, 1).value = 'RINGKASAN ROMBEL & SISWA PER TINGKAT & JURUSAN';
      ws2.getCell(r2, 1).font = { name: 'Arial', size: 11, bold: true };
      ws2.getCell(r2, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws2.getRow(r2).height = 17;
      r2++;

      ws2.mergeCells(r2, 1, r2, cols2);
      ws2.getCell(r2, 1).value = `TAHUN PELAJARAN ${tahunAjaranLabel}`;
      ws2.getCell(r2, 1).font = { name: 'Arial', size: 9.5, bold: true };
      ws2.getCell(r2, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws2.getRow(r2).height = 15;
      r2 += 2;

      // Tabel A: Per Tingkat
      ws2.mergeCells(r2, 1, r2, cols2);
      ws2.getCell(r2, 1).value = 'A. REKAPITULASI PER TINGKAT';
      ws2.getCell(r2, 1).font = { name: 'Arial', size: 9.5, bold: true };
      r2++;

      ['NO', 'TINGKAT', 'ROMBEL', 'LAKI-LAKI (L)', 'PEREMPUAN (P)', 'TOTAL SISWA'].forEach((h, i) => {
        const cell = ws2.getCell(r2, i + 1);
        cell.value = h;
        cell.font = { name: 'Arial', size: 8.5, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.border = thinBorder;
      });
      ws2.getRow(r2).height = 19;
      r2++;

      groupedByTingkat.forEach((g, idx) => {
        ws2.getRow(r2).height = 17;
        ws2.getCell(r2, 1).value = idx + 1;
        ws2.getCell(r2, 2).value = `Tingkat ${toRoman(g.tingkat)} (Kelas ${g.tingkat})`;
        ws2.getCell(r2, 3).value = g.rombel;
        ws2.getCell(r2, 4).value = g.laki;
        ws2.getCell(r2, 5).value = g.perempuan;
        ws2.getCell(r2, 6).value = g.total;
        for (let c = 1; c <= cols2; c++) {
          const cell = ws2.getCell(r2, c);
          cell.font = { name: 'Arial', size: 8.5, bold: c === 6 };
          cell.alignment = { horizontal: c === 2 ? 'left' : 'center', vertical: 'middle' };
          cell.border = thinBorder;
        }
        r2++;
      });

      ws2.getRow(r2).height = 19;
      ws2.mergeCells(r2, 1, r2, 2);
      ws2.getCell(r2, 1).value = 'TOTAL';
      ws2.getCell(r2, 3).value = grandTotals.rombel;
      ws2.getCell(r2, 4).value = grandTotals.laki;
      ws2.getCell(r2, 5).value = grandTotals.perempuan;
      ws2.getCell(r2, 6).value = grandTotals.total;
      for (let c = 1; c <= cols2; c++) {
        const cell = ws2.getCell(r2, c);
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        cell.border = thinBorder;
      }
      r2 += 2;

      // Tabel B: Per Jurusan
      ws2.mergeCells(r2, 1, r2, cols2);
      ws2.getCell(r2, 1).value = 'B. REKAPITULASI PER JURUSAN / PROGRAM KEAHLIAN';
      ws2.getCell(r2, 1).font = { name: 'Arial', size: 9.5, bold: true };
      r2++;

      ['NO', 'JURUSAN / KOMPETENSI', 'ROMBEL', 'LAKI-LAKI (L)', 'PEREMPUAN (P)', 'TOTAL SISWA'].forEach((h, i) => {
        const cell = ws2.getCell(r2, i + 1);
        cell.value = h;
        cell.font = { name: 'Arial', size: 8.5, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.border = thinBorder;
      });
      ws2.getRow(r2).height = 19;
      r2++;

      groupedByJurusan.forEach((j, idx) => {
        ws2.getRow(r2).height = 17;
        ws2.getCell(r2, 1).value = idx + 1;
        ws2.getCell(r2, 2).value = j.nama;
        ws2.getCell(r2, 3).value = j.rombel;
        ws2.getCell(r2, 4).value = j.laki;
        ws2.getCell(r2, 5).value = j.perempuan;
        ws2.getCell(r2, 6).value = j.total;
        for (let c = 1; c <= cols2; c++) {
          const cell = ws2.getCell(r2, c);
          cell.font = { name: 'Arial', size: 8.5, bold: c === 6 };
          cell.alignment = { horizontal: c === 2 ? 'left' : 'center', vertical: 'middle' };
          cell.border = thinBorder;
        }
        r2++;
      });

      ws2.getRow(r2).height = 19;
      ws2.mergeCells(r2, 1, r2, 2);
      ws2.getCell(r2, 1).value = 'TOTAL';
      ws2.getCell(r2, 3).value = grandTotals.rombel;
      ws2.getCell(r2, 4).value = grandTotals.laki;
      ws2.getCell(r2, 5).value = grandTotals.perempuan;
      ws2.getCell(r2, 6).value = grandTotals.total;
      for (let c = 1; c <= cols2; c++) {
        const cell = ws2.getCell(r2, c);
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        cell.border = thinBorder;
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const suffix = filterTingkat ? `Tingkat_${filterTingkat}` : 'Semua_Tingkat';
      a.download = `Rekap_Data_Kelas_${suffix}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Excel Rekapitulasi Kelas (2 sheet) berhasil diunduh!', { id: toastId });
    } catch (err: any) {
      console.error('[Excel Rekap Kelas Error]:', err);
      toast.error(err?.message || 'Gagal mengekspor Excel Rekap Kelas.', { id: toastId });
    } finally {
      setIsExportingExcel(false);
    }
  };

  let rowNum = 1;

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title="Rekapitulasi Data Kelas & Jumlah Siswa (L/P)"
      subtitle={`${grandTotals.rombel} Rombel • L: ${grandTotals.laki} • P: ${grandTotals.perempuan} • Total: ${grandTotals.total} Siswa`}
      orientation="portrait"
      size="5xl"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={setShowLogoDaerah}
      onToggleLogoSekolah={setShowLogoSekolah}
      documentId={`Rekap_Data_Kelas_${filterTingkat || 'Semua'}`}
      extraActions={
        <button
          type="button"
          disabled={isExportingExcel || isLoading || filteredKelas.length === 0}
          onClick={handleExportExcel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
        >
          {isExportingExcel ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FileSpreadsheet className="w-3.5 h-3.5" />
          )}
          <span>Export Excel Rekap (.xlsx)</span>
        </button>
      }
      subHeader={
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-500">Tingkat:</span>
              <select
                value={filterTingkat}
                onChange={(e) => setFilterTingkat(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs"
              >
                <option value="">Semua Tingkat</option>
                {availableTingkat.map((t) => (
                  <option key={t} value={String(t)}>
                    Tingkat {toRoman(t)} ({t})
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyActive}
                onChange={(e) => setOnlyActive(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Hanya Kelas Aktif</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
              Rombel: {grandTotals.rombel}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
              L: {grandTotals.laki}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              P: {grandTotals.perempuan}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
              Total: {grandTotals.total}
            </span>
          </div>
        </div>
      }
    >
      {isLoading || isFetching ? (
        <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span>Memuat rekapitulasi data kelas...</span>
        </div>
      ) : (
        <PrintDocumentSheet
          orientation="portrait"
          pageNumber={1}
          totalPages={1}
          footerText={`Rekap Data Kelas — ${schoolNameDisplay}`}
          style={{ letterSpacing: 'normal' }}
        >
          <PrintHeader showLogoDaerah={showLogoDaerah} showLogoSekolah={showLogoSekolah} />

          <div className="text-center mt-2 mb-3">
            <h2 className="text-[13px] font-bold text-black uppercase leading-snug">
              REKAPITULASI DATA KELAS &amp; JUMLAH SISWA
            </h2>
            <p className="text-[10.5px] font-bold text-black uppercase">
              TAHUN PELAJARAN {tahunAjaranLabel} — {scopeSubtitle.toUpperCase()}
            </p>
          </div>

          <table className="w-full border-collapse text-black" style={{ fontSize: '8.5px', tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '5%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '21%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: '7%' }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black text-center font-bold py-1">NO</th>
                <th className="border border-black text-left font-bold px-1.5 py-1">NAMA KELAS</th>
                <th className="border border-black text-center font-bold py-1">TINGKAT</th>
                <th className="border border-black text-left font-bold px-1.5 py-1">JURUSAN</th>
                <th className="border border-black text-left font-bold px-1.5 py-1">WALI KELAS</th>
                <th className="border border-black text-center font-bold py-1">L</th>
                <th className="border border-black text-center font-bold py-1">P</th>
                <th className="border border-black text-center font-bold py-1">JML</th>
                <th className="border border-black text-center font-bold py-1">STATUS</th>
              </tr>
            </thead>
            <tbody>
              {groupedByTingkat.length === 0 ? (
                <tr>
                  <td colSpan={9} className="border border-black text-center py-4 text-slate-500">
                    Tidak ada data kelas.
                  </td>
                </tr>
              ) : (
                <>
                  {groupedByTingkat.map((group) => (
                    <React.Fragment key={group.tingkat}>
                      {group.items.map((k) => {
                        const l = k.gender_counts?.laki_laki ?? 0;
                        const p = k.gender_counts?.perempuan ?? 0;
                        const tot = k.gender_counts?.total ?? k._count?.Siswa ?? (l + p);
                        const walas = (k.WaliKelas as any)?.[0]?.Guru?.nama_guru || '-';
                        return (
                          <tr key={k.id} style={{ height: '17px' }}>
                            <td className="border border-black text-center py-0 px-0.5">{rowNum++}</td>
                            <td className="border border-black text-left py-0 px-1.5 font-semibold whitespace-nowrap overflow-hidden">
                              <div className="truncate">{k.nama_kelas}</div>
                            </td>
                            <td className="border border-black text-center py-0 px-0.5">Tk. {k.tingkat}</td>
                            <td className="border border-black text-left py-0 px-1.5 whitespace-nowrap overflow-hidden">
                              <div className="truncate">{k.Jurusan?.nama || k.nama_jurusan || 'Umum'}</div>
                            </td>
                            <td className="border border-black text-left py-0 px-1.5 whitespace-nowrap overflow-hidden">
                              <div className="truncate">{walas}</div>
                            </td>
                            <td className="border border-black text-center py-0 px-0.5">{l}</td>
                            <td className="border border-black text-center py-0 px-0.5">{p}</td>
                            <td className="border border-black text-center py-0 px-0.5 font-bold">{tot}</td>
                            <td className="border border-black text-center py-0 px-0.5">
                              {k.is_active ? 'Aktif' : 'Nonaktif'}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-50 font-bold" style={{ height: '18px' }}>
                        <td colSpan={5} className="border border-black text-right px-2 py-0.5">
                          Subtotal Tingkat {toRoman(group.tingkat)} ({group.rombel} Rombel)
                        </td>
                        <td className="border border-black text-center py-0.5">{group.laki}</td>
                        <td className="border border-black text-center py-0.5">{group.perempuan}</td>
                        <td className="border border-black text-center py-0.5">{group.total}</td>
                        <td className="border border-black" />
                      </tr>
                    </React.Fragment>
                  ))}
                  <tr className="bg-slate-200 font-bold" style={{ height: '20px' }}>
                    <td colSpan={5} className="border border-black text-right px-2 py-0.5">
                      TOTAL KESELURUHAN ({grandTotals.rombel} Rombel)
                    </td>
                    <td className="border border-black text-center py-0.5">{grandTotals.laki}</td>
                    <td className="border border-black text-center py-0.5">{grandTotals.perempuan}</td>
                    <td className="border border-black text-center py-0.5">{grandTotals.total}</td>
                    <td className="border border-black" />
                  </tr>
                </>
              )}
            </tbody>
          </table>

          <div className="mt-4">
            <UniversalDocumentSignatures layout="single_kepsek" />
          </div>
        </PrintDocumentSheet>
      )}
    </UniversalDocumentModal>
  );
};
