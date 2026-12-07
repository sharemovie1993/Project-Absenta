import type { RadarKelasGroup } from '@/components/dashboard/staff/beranda/TeacherRadarRemedialSubTab';
import type { RadarRemedialItem } from '@/components/dashboard/staff/beranda/RemedialQuickModal';

export interface ExportRadarRemedialExcelParams {
  kelasGroups: RadarKelasGroup[];
  title: string;
  periodLabel: string;
  scopeLabel: string;
  kkm: number;
  statusFilterLabel: string;
}

function getReadableStatus(status: RadarRemedialItem['status']): string {
  if (status === 'needs_remedial') return 'Butuh Remedial';
  if (status === 'unassessed') return 'Belum Ada Nilai';
  return 'Tuntas KKM';
}

function sanitizeFileSegment(raw: string): string {
  return (raw || 'Rombel')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'Rombel';
}

/**
 * Mengekspor daftar ketuntasan & remedial siswa terkelompok per Kelas & Mata Pelajaran
 * menjadi berkas Excel (.xlsx) 2 sheet: Daftar Siswa (terkelompok) & Ringkasan Per Mapel.
 */
export async function exportRadarRemedialExcel(
  params: ExportRadarRemedialExcelParams,
): Promise<void> {
  const { kelasGroups, title, periodLabel, scopeLabel, kkm, statusFilterLabel } = params;

  const [{ default: ExcelJS }, { saveAs }] = await Promise.all([
    import('exceljs'),
    import('file-saver'),
  ]);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Absenta';
  workbook.created = new Date();

  const printedAt = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // ── Sheet 1: Daftar Siswa Terkelompok Per Kelas & Mapel ──────────────────────
  const listSheet = workbook.addWorksheet('Daftar Siswa');
  listSheet.columns = [
    { key: 'no', width: 6 },
    { key: 'nis', width: 15 },
    { key: 'nama_siswa', width: 30 },
    { key: 'kelas', width: 16 },
    { key: 'mapel', width: 28 },
    { key: 'guru', width: 24 },
    { key: 'nilai', width: 11 },
    { key: 'kkm', width: 8 },
    { key: 'status', width: 18 },
  ];

  const titleRow = listSheet.addRow([title.toUpperCase()]);
  listSheet.mergeCells('A1:I1');
  titleRow.height = 24;
  titleRow.getCell(1).font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };
  titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const metaRow = listSheet.addRow([
    `Periode: ${periodLabel}  |  Cakupan: ${scopeLabel}  |  Filter: ${statusFilterLabel}  |  KKM: ${kkm}  |  Dicetak: ${printedAt}`,
  ]);
  listSheet.mergeCells('A2:I2');
  metaRow.height = 18;
  metaRow.getCell(1).font = { italic: true, size: 9.5, color: { argb: 'FF475569' } };
  metaRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  listSheet.addRow([]);

  const thinBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  };

  for (const kelasGroup of kelasGroups) {
    for (const mapelGroup of kelasGroup.mapelGroups) {
      const groupTitle =
        `KELAS: ${kelasGroup.nama_kelas}  •  MAPEL: ${mapelGroup.nama_mapel}  •  ` +
        `PENGAJAR: ${mapelGroup.nama_guru || 'Guru Pengajar'}  —  ` +
        `${mapelGroup.counts.total} Siswa (Remedial: ${mapelGroup.counts.needs_remedial}, Kosong: ${mapelGroup.counts.unassessed}, Tuntas: ${mapelGroup.counts.completed})`;

      const groupRow = listSheet.addRow([groupTitle]);
      const groupRowNumber = groupRow.number;
      listSheet.mergeCells(groupRowNumber, 1, groupRowNumber, 9);
      groupRow.height = 20;
      groupRow.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF1E1B4B' } };
      groupRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
      groupRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
      for (let c = 1; c <= 9; c++) {
        groupRow.getCell(c).border = thinBorder;
      }

      const headerRow = listSheet.addRow([
        'No',
        'NIS',
        'Nama Siswa',
        'Kelas',
        'Mata Pelajaran',
        'Guru Pengajar',
        'Nilai',
        'KKM',
        'Status',
      ]);
      headerRow.height = 19;
      for (let c = 1; c <= 9; c++) {
        const cell = headerRow.getCell(c);
        cell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        cell.border = thinBorder;
        cell.alignment = {
          vertical: 'middle',
          horizontal: c === 1 || c === 7 || c === 8 || c === 9 ? 'center' : 'left',
        };
      }

      mapelGroup.items.forEach((item, idx) => {
        const row = listSheet.addRow([
          idx + 1,
          String(item.nis || '-'),
          item.nama_siswa || '-',
          item.nama_kelas || kelasGroup.nama_kelas,
          item.nama_mapel || mapelGroup.nama_mapel,
          item.nama_guru || mapelGroup.nama_guru || 'Guru Pengajar',
          item.nilai_saat_ini !== null && item.nilai_saat_ini !== undefined
            ? item.nilai_saat_ini
            : 'Kosong',
          mapelGroup.kkm,
          getReadableStatus(item.status),
        ]);
        row.height = 18;

        for (let c = 1; c <= 9; c++) {
          const cell = row.getCell(c);
          cell.font = { size: 9.5, color: { argb: 'FF1E293B' } };
          cell.border = thinBorder;
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 1 || c === 7 || c === 8 || c === 9 ? 'center' : 'left',
          };
        }

        // Pastikan NIS disimpan sebagai teks agar nol di depan tidak hilang
        row.getCell(2).numFmt = '@';

        // Highlight status cell
        const statusCell = row.getCell(9);
        if (item.status === 'needs_remedial') {
          statusCell.font = { bold: true, size: 9.5, color: { argb: 'FFBE123C' } };
          statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
        } else if (item.status === 'unassessed') {
          statusCell.font = { bold: true, size: 9.5, color: { argb: 'FFB45309' } };
          statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        } else {
          statusCell.font = { bold: true, size: 9.5, color: { argb: 'FF047857' } };
          statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
        }
      });

      listSheet.addRow([]);
    }
  }

  // ── Sheet 2: Ringkasan Per Kelas & Mata Pelajaran ────────────────────────────
  const summarySheet = workbook.addWorksheet('Ringkasan Per Mapel');
  summarySheet.columns = [
    { key: 'no', width: 6 },
    { key: 'kelas', width: 16 },
    { key: 'mapel', width: 30 },
    { key: 'guru', width: 25 },
    { key: 'kkm', width: 8 },
    { key: 'total', width: 14 },
    { key: 'remedial', width: 15 },
    { key: 'kosong', width: 16 },
    { key: 'tuntas', width: 14 },
  ];

  const sumTitleRow = summarySheet.addRow(['RINGKASAN KETUNTASAN PER KELAS & MATA PELAJARAN']);
  summarySheet.mergeCells('A1:I1');
  sumTitleRow.height = 24;
  sumTitleRow.getCell(1).font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };
  sumTitleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  sumTitleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const sumMetaRow = summarySheet.addRow([
    `Periode: ${periodLabel}  |  Cakupan: ${scopeLabel}  |  Filter: ${statusFilterLabel}  |  Dicetak: ${printedAt}`,
  ]);
  summarySheet.mergeCells('A2:I2');
  sumMetaRow.height = 18;
  sumMetaRow.getCell(1).font = { italic: true, size: 9.5, color: { argb: 'FF475569' } };

  summarySheet.addRow([]);

  const sumHeaderRow = summarySheet.addRow([
    'No',
    'Kelas',
    'Mata Pelajaran',
    'Guru Pengajar',
    'KKM',
    'Total Terdata',
    'Perlu Remedial',
    'Belum Ada Nilai',
    'Tuntas KKM',
  ]);
  sumHeaderRow.height = 20;
  for (let c = 1; c <= 9; c++) {
    const cell = sumHeaderRow.getCell(c);
    cell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = thinBorder;
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 1 || c >= 5 ? 'center' : 'left',
    };
  }

  let summaryNo = 1;
  let grandTotal = 0;
  let grandRemedial = 0;
  let grandKosong = 0;
  let grandTuntas = 0;

  for (const kelasGroup of kelasGroups) {
    for (const mapelGroup of kelasGroup.mapelGroups) {
      grandTotal += mapelGroup.counts.total;
      grandRemedial += mapelGroup.counts.needs_remedial;
      grandKosong += mapelGroup.counts.unassessed;
      grandTuntas += mapelGroup.counts.completed;

      const sRow = summarySheet.addRow([
        summaryNo++,
        kelasGroup.nama_kelas,
        mapelGroup.nama_mapel,
        mapelGroup.nama_guru || 'Guru Pengajar',
        mapelGroup.kkm,
        mapelGroup.counts.total,
        mapelGroup.counts.needs_remedial,
        mapelGroup.counts.unassessed,
        mapelGroup.counts.completed,
      ]);
      sRow.height = 18;
      for (let c = 1; c <= 9; c++) {
        const cell = sRow.getCell(c);
        cell.font = { size: 9.5, color: { argb: 'FF1E293B' } };
        cell.border = thinBorder;
        cell.alignment = {
          vertical: 'middle',
          horizontal: c === 1 || c >= 5 ? 'center' : 'left',
        };
      }
    }
  }

  const totalRow = summarySheet.addRow([
    '',
    'TOTAL',
    '',
    '',
    '',
    grandTotal,
    grandRemedial,
    grandKosong,
    grandTuntas,
  ]);
  totalRow.height = 20;
  for (let c = 1; c <= 9; c++) {
    const cell = totalRow.getCell(c);
    cell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    cell.border = thinBorder;
    cell.alignment = {
      vertical: 'middle',
      horizontal: c >= 5 ? 'center' : 'left',
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `Radar_Ketuntasan_${sanitizeFileSegment(scopeLabel)}_${dateStamp}.xlsx`;
  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName,
  );
}
