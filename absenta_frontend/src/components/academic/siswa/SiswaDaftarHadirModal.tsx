import React, { useEffect, useMemo, useState } from 'react';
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
import { getSiswaList } from '@/api/academic/siswa.api';
import { normalizeStudentIdentity } from '@/utils/academic/academicIdentityNormalizer';
import type { Kelas, Siswa } from '@/types/academic';

type DaftarHadirTemplate = 'harian_12jam' | 'bulanan_31';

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

  const normalizedStudents = useMemo(() => {
    const raw: Siswa[] = siswaRes?.data || [];
    return [...raw]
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
  }, [siswaRes]);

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
  const jurusanLabel =
    (selectedKelas?.Jurusan as any)?.nama ||
    (selectedKelas?.Jurusan as any)?.nama_jurusan ||
    (selectedKelas as any)?.ProgramKeahlian?.nama ||
    '-';
  const tahunAjaranText =
    tahunPelajaranLabel ||
    `${selectedYear}/${selectedYear + 1}`;
  const bulanNama = BULAN_LIST[selectedMonth] || 'Januari';

  const handleExportExcel = async () => {
    if (!selectedKelasId || normalizedStudents.length === 0) {
      toast.error('Tidak ada data siswa untuk diekspor ke Excel.');
      return;
    }

    setIsExportingExcel(true);
    const toastId = toast.loading('Menyiapkan berkas Excel Daftar Hadir...');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = headerData?.namaSekolah || 'Absenta';
      workbook.created = new Date();

      const sheetName = `Daftar Hadir ${kelasLabel}`.replace(/[\\/*?:[\]]/g, '').slice(0, 31);
      const ws = workbook.addWorksheet(sheetName, {
        pageSetup: {
          paperSize: 9, // A4
          orientation,
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
        },
      });

      const isHarian = template === 'harian_12jam';
      const totalCols = isHarian ? 28 : 39; // Harian (1:1 Cetak Berkas): 4 info (NO,NIS,NISN,NAMA) + 24 jam | Bulanan: 5 info + 31 tgl + 3 rekap (S,I,A)

      const thinBorder: any = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } },
      };

      // Kop Ringkas Institusi
      const schoolTitle = (headerData?.namaSekolah || 'SEKOLAH').toUpperCase();
      const docTitle = isHarian
        ? 'DAFTAR HADIR HARIAN SISWA'
        : `DAFTAR HADIR BULANAN SISWA — ${bulanNama.toUpperCase()} ${selectedYear}`;

      ws.mergeCells(1, 1, 1, totalCols);
      const r1 = ws.getCell(1, 1);
      r1.value = schoolTitle;
      r1.font = { name: 'Arial', size: 12, bold: true };
      r1.alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(2, 1, 2, totalCols);
      const r2 = ws.getCell(2, 1);
      r2.value = docTitle;
      r2.font = { name: 'Arial', size: 11, bold: true };
      r2.alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(3, 1, 3, totalCols);
      const r3 = ws.getCell(3, 1);
      r3.value = `TAHUN PELAJARAN ${tahunAjaranText}`;
      r3.font = { name: 'Arial', size: 9.5, bold: true };
      r3.alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(5, 1, 5, 4);
      ws.getCell(5, 1).value = `Program Keahlian : ${jurusanLabel}`;
      ws.getCell(5, 1).font = { name: 'Arial', size: 9, bold: true };

      ws.mergeCells(6, 1, 6, 4);
      ws.getCell(6, 1).value = `Tingkat/Konsentrasi Keahlian : ${kelasLabel}`;
      ws.getCell(6, 1).font = { name: 'Arial', size: 9, bold: true };

      // Column widths
      ws.getColumn(1).width = 4.5;  // NO
      ws.getColumn(2).width = 13;   // NIS
      ws.getColumn(3).width = 14;   // NISN
      ws.getColumn(4).width = 30;   // NAMA SISWA

      const headerStartRow = 8;

      if (isHarian) {
        for (let c = 5; c <= 28; c++) ws.getColumn(c).width = 3.1;

        // 3-row header 1:1 Cetak Berkas Akademik (pdfAcademicAttendance.ts)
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
      } else {
        ws.getColumn(5).width = 4.5;  // L/P
        for (let c = 6; c <= 36; c++) ws.getColumn(c).width = 2.9;
        for (let c = 37; c <= 39; c++) ws.getColumn(c).width = 4.2;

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
      }

      // Data Rows
      let rowIdx = isHarian ? headerStartRow + 3 : headerStartRow + 2;
      normalizedStudents.forEach((s, idx) => {
        ws.getRow(rowIdx).height = 16;
        ws.getCell(rowIdx, 1).value = idx + 1;
        ws.getCell(rowIdx, 2).value = s.nis;
        ws.getCell(rowIdx, 3).value = s.nisn;
        ws.getCell(rowIdx, 4).value = s.nama;
        if (!isHarian) {
          ws.getCell(rowIdx, 5).value = s.jk;
        }

        for (let c = 1; c <= totalCols; c++) {
          const cell = ws.getCell(rowIdx, c);
          cell.font = { name: 'Arial', size: 8 };
          cell.alignment = {
            horizontal: c === 4 ? 'left' : 'center',
            vertical: 'middle',
            wrapText: false,
            shrinkToFit: c === 4,
          };
          cell.border = thinBorder;
        }
        rowIdx++;
      });

      // Baris penutup +++ (1:1 Cetak Berkas Akademik)
      if (isHarian) {
        ws.getRow(rowIdx).height = 16;
        ws.getCell(rowIdx, 4).value = '+++';
        for (let c = 1; c <= totalCols; c++) {
          const cell = ws.getCell(rowIdx, c);
          cell.font = { name: 'Arial', size: 8, bold: true };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = thinBorder;
        }
        rowIdx++;
      }

      // Summary Row
      ws.mergeCells(rowIdx, 1, rowIdx, totalCols);
      const sumCell = ws.getCell(rowIdx, 1);
      sumCell.value = `Rekapitulasi Kelas ${kelasLabel}  —  Laki-laki: ${genderStats.lakiLaki}  |  Perempuan: ${genderStats.perempuan}  |  Total Siswa: ${genderStats.total}`;
      sumCell.font = { name: 'Arial', size: 8.5, bold: true };
      sumCell.alignment = { horizontal: 'left', vertical: 'middle' };
      ws.getRow(rowIdx).height = 20;

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeKelas = kelasLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
      a.href = url;
      a.download = isHarian
        ? `Daftar_Hadir_Harian_${safeKelas}.xlsx`
        : `Daftar_Hadir_Bulanan_${safeKelas}_${bulanNama}_${selectedYear}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Berkas Excel Daftar Hadir berhasil diunduh!', { id: toastId });
    } catch (err: any) {
      console.error('[Excel Daftar Hadir Error]:', err);
      toast.error(err?.message || 'Gagal mengekspor Excel.', { id: toastId });
    } finally {
      setIsExportingExcel(false);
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
        <button
          type="button"
          disabled={isExportingExcel || isLoading || normalizedStudents.length === 0}
          onClick={handleExportExcel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
        >
          {isExportingExcel ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FileSpreadsheet className="w-3.5 h-3.5" />
          )}
          <span>Export Excel (.xlsx)</span>
        </button>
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
      ) : (
        <PrintDocumentSheet
          orientation={orientation}
          pageNumber={1}
          totalPages={1}
          footerText={`Daftar Hadir ${kelasLabel} — ${headerData?.namaSekolah || 'Sekolah'}`}
          style={{ letterSpacing: 'normal' }}
        >
          <PrintHeader
            showLogoDaerah={showLogoDaerah}
            showLogoSekolah={showLogoSekolah}
          />

          {/* Document Title */}
          <div className="text-center mt-2 mb-3" style={{ letterSpacing: 'normal' }}>
            <h2 className="text-[13px] font-bold text-black uppercase leading-snug">
              {template === 'harian_12jam'
                ? 'DAFTAR HADIR HARIAN SISWA'
                : `DAFTAR HADIR BULANAN SISWA — ${bulanNama.toUpperCase()} ${selectedYear}`}
            </h2>
            <p className="text-[11px] font-bold text-black uppercase">
              TAHUN PELAJARAN {tahunAjaranText}
            </p>
          </div>

          {/* Class Info Metadata (1:1 Cetak Berkas Akademik) */}
          <div className="flex items-start justify-between text-[10px] text-black font-bold mb-2">
            <table className="border-collapse">
              <tbody>
                <tr>
                  <td className="pr-3 py-0.5">Program Keahlian</td>
                  <td className="px-1">:</td>
                  <td>{jurusanLabel}</td>
                </tr>
                <tr>
                  <td className="pr-3 py-0.5">Tingkat/Konsentrasi Keahlian</td>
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
              style={{ fontSize: '8px', tableLayout: 'fixed', lineHeight: 1.1 }}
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
                    <div className="mx-auto mt-1 mb-0.5 w-4/5 border-b border-dotted border-black" />
                  </th>
                  <th colSpan={12} className="border border-black text-center font-bold py-0.5 px-1 leading-tight">
                    <div>Hari / Tanggal :</div>
                    <div className="mx-auto mt-1 mb-0.5 w-4/5 border-b border-dotted border-black" />
                  </th>
                </tr>
                <tr className="bg-white">
                  <th colSpan={12} className="border border-black text-center font-bold py-0.5">JAM KE-</th>
                  <th colSpan={12} className="border border-black text-center font-bold py-0.5">JAM KE-</th>
                </tr>
                <tr className="bg-white">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <th key={`d1-${i}`} className="border border-black text-center font-bold p-0" style={{ height: '14px' }}>
                      {i + 1}
                    </th>
                  ))}
                  {Array.from({ length: 12 }).map((_, i) => (
                    <th key={`d2-${i}`} className="border border-black text-center font-bold p-0" style={{ height: '14px' }}>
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
                      <tr key={s.id} style={{ height: '17px' }}>
                        <td className="border border-black text-center p-0 align-middle whitespace-nowrap" style={{ height: '17px' }}>
                          {idx + 1}
                        </td>
                        <td className="border border-black text-center px-0.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={{ height: '17px' }}>
                          <div className="truncate leading-none">{s.nis}</div>
                        </td>
                        <td className="border border-black text-center px-0.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={{ height: '17px' }}>
                          <div className="truncate leading-none">{s.nisn}</div>
                        </td>
                        <td className="border border-black text-left px-1.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={{ height: '17px' }}>
                          <div className="truncate leading-none">{s.nama}</div>
                        </td>
                        {Array.from({ length: 24 }).map((_, i) => (
                          <td key={i} className="border border-black p-0" style={{ height: '17px' }} />
                        ))}
                      </tr>
                    ))}
                    <tr style={{ height: '17px' }}>
                      <td className="border border-black text-center p-0" style={{ height: '17px' }} />
                      <td className="border border-black text-center p-0" style={{ height: '17px' }} />
                      <td className="border border-black text-center p-0" style={{ height: '17px' }} />
                      <td className="border border-black text-center p-0 align-middle font-bold leading-none" style={{ height: '17px' }}>+++</td>
                      {Array.from({ length: 24 }).map((_, i) => (
                        <td key={`end-${i}`} className="border border-black p-0" style={{ height: '17px' }} />
                      ))}
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          ) : (
            <table
              className="w-full border-collapse text-black"
              style={{ fontSize: '8px', tableLayout: 'fixed', lineHeight: 1.1 }}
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
                    <th key={`t-${i}`} className="border border-black text-center font-bold p-0" style={{ height: '14px' }}>
                      {i + 1}
                    </th>
                  ))}
                  <th className="border border-black text-center font-bold p-0" style={{ height: '14px' }}>S</th>
                  <th className="border border-black text-center font-bold p-0" style={{ height: '14px' }}>I</th>
                  <th className="border border-black text-center font-bold p-0" style={{ height: '14px' }}>A</th>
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
                    <tr key={s.id} style={{ height: '17px' }}>
                      <td className="border border-black text-center p-0 align-middle whitespace-nowrap" style={{ height: '17px' }}>
                        {idx + 1}
                      </td>
                      <td className="border border-black text-center px-0.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={{ height: '17px' }}>
                        <div className="truncate leading-none">{s.nis}</div>
                      </td>
                      <td className="border border-black text-left px-1.5 py-0 align-middle whitespace-nowrap overflow-hidden" style={{ height: '17px' }}>
                        <div className="truncate leading-none">{s.nama}</div>
                      </td>
                      <td className="border border-black text-center p-0 align-middle font-semibold whitespace-nowrap" style={{ height: '17px' }}>
                        {s.jk}
                      </td>
                      {Array.from({ length: 34 }).map((_, i) => (
                        <td key={i} className="border border-black p-0" style={{ height: '17px' }} />
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* Legend & Signatures (SSOT UniversalDocumentSignatures) */}
          <div className="mt-2 text-[8.5px] text-slate-700 flex items-center justify-between">
            <span>Keterangan: <strong>H</strong> = Hadir &nbsp;|&nbsp; <strong>S</strong> = Sakit &nbsp;|&nbsp; <strong>I</strong> = Izin &nbsp;|&nbsp; <strong>A</strong> = Alpha</span>
            <span>Laki-laki: <strong>{genderStats.lakiLaki}</strong> • Perempuan: <strong>{genderStats.perempuan}</strong> • Total: <strong>{genderStats.total}</strong></span>
          </div>

          <div className="mt-3">
            <UniversalDocumentSignatures
              layout="dual_walas_kepsek"
              kelasId={selectedKelasId}
              tahunPelajaranId={tahunPelajaranId || undefined}
              semesterId={semesterId || undefined}
            />
          </div>
        </PrintDocumentSheet>
      )}
    </UniversalDocumentModal>
  );
};
