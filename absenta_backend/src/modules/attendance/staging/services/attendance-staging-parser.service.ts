import * as xlsx from 'xlsx';
import axios from 'axios';
import { appLogger } from '@/utils/app-logger';

export interface ParsedAttendanceSession {
  colIndex: number;
  dateStr: string; // "12-10-2026"
  dateIso: string; // "2026-10-12"
  day: string; // "SENIN", "SELASA", etc.
  sessionCode: string; // "UP", "AP", "AS"
  defaultType: 'UPACARA' | 'KETARUNAAN' | 'DUHA' | 'APEL_SORE';
}

export interface ParsedAttendanceStudent {
  no: number;
  nis: string;
  nisn: string;
  nama: string;
  attendance: Record<string, 'HADIR' | 'TERLAMBAT' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPENSASI'>; // key: `${dateIso}_${sessionCode}`
  siswa_id?: string;
  is_matched?: boolean;
  matched_db_name?: string;
}

export interface ParsedAttendanceSheetData {
  sheetName: string;
  namaKelas: string;
  programKeahlian?: string;
  tahunPelajaran?: string;
  rentangTanggal?: string;
  sessionCount: number;
  sessions: ParsedAttendanceSession[];
  studentCount: number;
  students: ParsedAttendanceStudent[];
}

export class AttendanceStagingParserService {
  /**
   * Ekstrak Spreadsheet ID dari format URL Google Sheet / Google Drive
   */
  static extractSpreadsheetId(url: string): string | null {
    if (!url) return null;
    const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : null;
  }

  /**
   * Unduh file Google Spreadsheet sebagai XLSX buffer
   */
  static async fetchSpreadsheetBuffer(url: string): Promise<{ buffer: Buffer; spreadsheetId: string }> {
    const spreadsheetId = this.extractSpreadsheetId(url);
    if (!spreadsheetId) {
      throw new Error('URL Google Sheet tidak valid. Pastikan tautan memiliki format /spreadsheets/d/{SPREADSHEET_ID}');
    }

    const exportUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=xlsx`;
    appLogger.info({ spreadsheetId, exportUrl }, 'Mengunduh Google Spreadsheet untuk Staging Absensi');

    try {
      const response = await axios.get(exportUrl, {
        responseType: 'arraybuffer',
        timeout: 60000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AbsentaStaging/1.0',
        },
      });

      return {
        buffer: Buffer.from(response.data),
        spreadsheetId,
      };
    } catch (err: any) {
      appLogger.error({ err: err.message, spreadsheetId }, 'Gagal mengunduh Google Spreadsheet');
      throw new Error(`Gagal mengunduh Google Sheet: ${err.message}. Pastikan izin share disetel ke "Siapa saja yang memiliki link (Viewer)".`);
    }
  }

  /**
   * Normalisasi berbagai format tanggal (DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, serial Excel, nama bulan ID/EN) ke YYYY-MM-DD
   */
  static normalizeDateToIso(rawInput: unknown): string | null {
    if (rawInput === null || rawInput === undefined) return null;

    if (rawInput instanceof Date && !isNaN(rawInput.getTime())) {
      return rawInput.toISOString().slice(0, 10);
    }

    // Excel / Google Sheets serial number (mis. 46307)
    if (typeof rawInput === 'number' && Number.isFinite(rawInput) && rawInput > 20000 && rawInput < 100000) {
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(rawInput) * 86400000;
      const d = new Date(utcMs);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }

    const raw = String(rawInput).trim();
    if (!raw) return null;

    if (/^\d{4,5}(\.\d+)?$/.test(raw)) {
      const num = Number(raw);
      if (num > 20000 && num < 100000) {
        const utcMs = Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000;
        const d = new Date(utcMs);
        if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
      }
    }

    // Sudah YYYY-MM-DD (atau YYYY/MM/DD)
    const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\b|T)/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      const check = new Date(`${y}-${m}-${d}T00:00:00.000Z`);
      if (!isNaN(check.getTime()) && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
        return `${y}-${m}-${d}`;
      }
    }

    // DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, atau DD-MM-YY
    const dmyMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (dmyMatch) {
      const d = dmyMatch[1].padStart(2, '0');
      const m = dmyMatch[2].padStart(2, '0');
      const y = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
      const check = new Date(`${y}-${m}-${d}T00:00:00.000Z`);
      if (!isNaN(check.getTime()) && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
        return `${y}-${m}-${d}`;
      }
    }

    // DD MMM YYYY / DD MMMM YYYY (Indonesia & Inggris)
    const monthMap: Record<string, string> = {
      JAN: '01', JANUARI: '01', JANUARY: '01',
      FEB: '02', FEBRUARI: '02', FEBRUARY: '02',
      MAR: '03', MARET: '03', MARCH: '03',
      APR: '04', APRIL: '04',
      MEI: '05', MAY: '05',
      JUN: '06', JUNI: '06', JUNE: '06',
      JUL: '07', JULI: '07', JULY: '07',
      AGU: '08', AGS: '08', AGUSTUS: '08', AUG: '08', AUGUST: '08',
      SEP: '09', SEPT: '09', SEPTEMBER: '09',
      OKT: '10', OKTOBER: '10', OCT: '10', OCTOBER: '10',
      NOV: '11', NOVEMBER: '11',
      DES: '12', DESEMBER: '12', DEC: '12', DECEMBER: '12',
    };
    const textMatch = raw.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{2,4})$/);
    if (textMatch) {
      const d = textMatch[1].padStart(2, '0');
      const mon = monthMap[textMatch[2].toUpperCase()];
      const y = textMatch[3].length === 2 ? `20${textMatch[3]}` : textMatch[3];
      if (mon) {
        const check = new Date(`${y}-${mon}-${d}T00:00:00.000Z`);
        if (!isNaN(check.getTime())) return `${y}-${mon}-${d}`;
      }
    }

    return null;
  }

  /**
   * Konversi format tanggal DD-MM-YYYY ke YYYY-MM-DD
   */
  static convertDateToIso(rawDate: string): string {
    return this.normalizeDateToIso(rawDate) || rawDate;
  }

  /**
   * Normalisasi nama hari
   */
  static normalizeDay(rawDay: string): string {
    const upper = (rawDay || '').toUpperCase().trim();
    if (upper.startsWith('SEN')) return 'SENIN';
    if (upper.startsWith('SEL')) return 'SELASA';
    if (upper.startsWith('RAB')) return 'RABU';
    if (upper.startsWith('KAM')) return 'KAMIS';
    if (upper.startsWith('JUM')) return 'JUMAT';
    if (upper.startsWith('SAB')) return 'SABTU';
    if (upper.startsWith('MIN') || upper.startsWith('AHA')) return 'MINGGU';
    return upper;
  }

  /**
   * Parse seluruh lembar (multi-sheet) dari XLSX buffer
   */
  static parseWorkbook(buffer: Buffer): ParsedAttendanceSheetData[] {
    const wb = xlsx.read(buffer, { type: 'buffer' });
    const results: ParsedAttendanceSheetData[] = [];

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
      if (!rows || rows.length < 16) continue;

      let tahunPelajaran: string | undefined = undefined;
      let namaKelas: string | undefined = undefined;
      let programKeahlian: string | undefined = undefined;

      // Scan 14 baris awal untuk metadata
      for (let r = 0; r < 14; r++) {
        const row = rows[r];
        if (!row) continue;
        for (let c = 0; c < row.length; c++) {
          const val = String(row[c] || '').trim();
          if (val.toUpperCase().includes('TAHUN PELAJARAN')) {
            const match = val.match(/(\d{4}\/\d{4})/);
            if (match) tahunPelajaran = match[1];
          }
          if (val.toUpperCase().startsWith('TINGKAT/KONSENTRASI KEAHLIAN')) {
            const nextVal = String(row[c + 3] || row[c + 2] || row[c + 1] || '');
            const clean = nextVal.replace(/^[:\s]+/, '').trim();
            if (clean) namaKelas = clean;
          }
          if (val.toUpperCase().startsWith('PROGRAM KEAHLIAN')) {
            const nextVal = String(row[c + 3] || row[c + 2] || row[c + 1] || '');
            const clean = nextVal.replace(/^[:\s]+/, '').trim();
            if (clean) programKeahlian = clean;
          }
        }
      }

      // Fallback nama kelas jika baris metadata kosong
      if (!namaKelas) {
        namaKelas = sheetName;
      }

      // Tanggal & Sesi dari Baris 12 (index 11), Baris 14 (index 13), Baris 15 (index 14)
      const dateRow = rows[11] || [];
      const dayRow = rows[13] || [];
      const sessionRow = rows[14] || [];

      const sessions: ParsedAttendanceSession[] = [];
      let currentDateStr: string | null = null;
      let currentDay: string | null = null;
      const collectedDates: string[] = [];

      for (let col = 4; col <= 15; col++) {
        const rawDate = dateRow[col];
        if (rawDate !== undefined && rawDate !== null && String(rawDate).trim() !== '') {
          const isoCheck = this.normalizeDateToIso(rawDate);
          if (typeof rawDate === 'number' && isoCheck) {
            const [yy, mm, dd] = isoCheck.split('-');
            currentDateStr = `${dd}-${mm}-${yy}`;
          } else {
            currentDateStr = String(rawDate).trim();
          }
          if (!collectedDates.includes(currentDateStr)) {
            collectedDates.push(currentDateStr);
          }
        }
        const rawDay = dayRow[col];
        if (rawDay) {
          currentDay = this.normalizeDay(String(rawDay));
        }

        const sessionCode = String(sessionRow[col] || '').trim().toUpperCase();
        if (sessionCode && currentDateStr && currentDay) {
          const dateIso = this.convertDateToIso(currentDateStr);
          let defaultType: 'UPACARA' | 'KETARUNAAN' | 'DUHA' | 'APEL_SORE' = 'KETARUNAAN';

          if (sessionCode === 'UP' || currentDay === 'SENIN') {
            defaultType = sessionCode === 'AS' ? 'APEL_SORE' : 'UPACARA';
          } else if (sessionCode === 'AS') {
            defaultType = 'APEL_SORE';
          } else if (currentDay === 'JUMAT') {
            defaultType = 'DUHA';
          } else {
            defaultType = 'KETARUNAAN';
          }

          sessions.push({
            colIndex: col,
            dateStr: currentDateStr,
            dateIso,
            day: currentDay,
            sessionCode,
            defaultType,
          });
        }
      }

      const rentangTanggal = collectedDates.length > 0
        ? `${collectedDates[0]} s/d ${collectedDates[collectedDates.length - 1]}`
        : undefined;

      // Baca Siswa mulai Baris 16 (index 15)
      const students: ParsedAttendanceStudent[] = [];
      for (let r = 15; r < rows.length; r++) {
        const row = rows[r];
        if (!row) continue;

        // 1. Cek baris footer/keterangan/tanda tangan pembina - STOP loop siswa
        const rowJoined = row.map((c: any) => String(c || '')).join(' ').toUpperCase();
        if (
          rowJoined.includes('PARAF PEMBINA') ||
          rowJoined.includes('PARAF PELATIH') ||
          rowJoined.includes('KETERANGAN :') ||
          rowJoined.includes('KETERANGAN:') ||
          rowJoined.includes('MENGETAHUI') ||
          rowJoined.includes('JUMLAH') ||
          rowJoined.includes('TOTAL') ||
          rowJoined.includes('REKAP') ||
          rowJoined.includes('WALI KELAS') ||
          rowJoined.includes('KEPALA SEKOLAH') ||
          rowJoined.includes('NIP.') ||
          rowJoined.includes('NIP ')
        ) {
          break; // Daftar siswa telah selesai, hentikan pembacaan baris bawah
        }

        const nama = String(row[3] || '').trim();
        if (!nama) continue;

        // 2. Proteksi jika baris legenda keterangan (I = IZIN, D = DISPENSASI, dll) terbaca
        const upperNama = nama.toUpperCase();
        if (
          upperNama.includes('=') ||
          /^[A-Z]\s*=\s*/i.test(nama) ||
          upperNama.startsWith('I =') ||
          upperNama.startsWith('D =') ||
          upperNama.startsWith('A =') ||
          upperNama.startsWith('S =') ||
          upperNama.startsWith('H =') ||
          upperNama.startsWith('UP =') ||
          upperNama.startsWith('AP =') ||
          upperNama.startsWith('AS =')
        ) {
          break; // Begitu menyentuh legenda keterangan, daftar siswa pasti sudah selesai
        }

        const no = Number(row[0]) || students.length + 1;
        let nis = String(row[1] || '').trim();
        let nisn = String(row[2] || '').trim();

        // Smart Swap / Detection: Prioritaskan NISN 10 digit Dapodik
        const cleanNisDigits = nis.replace(/[^0-9]/g, '');
        const cleanNisnDigits = nisn.replace(/[^0-9]/g, '');

        if (!cleanNisnDigits && cleanNisDigits.length === 10) {
          nisn = nis;
          nis = '';
        } else if (cleanNisDigits.length === 10 && cleanNisnDigits.length > 0 && cleanNisnDigits.length <= 6) {
          // Tertukar: kolom 1 adalah NISN (10 digit), kolom 2 adalah NIS lokal (4-6 digit)
          const temp = nis;
          nis = nisn;
          nisn = temp;
        }

        const attendance: Record<string, 'HADIR' | 'TERLAMBAT' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPENSASI'> = {};
        for (const sess of sessions) {
          const rawStatus = String(row[sess.colIndex] || '').trim().toUpperCase();
          // Kebijakan resmi: cell kosong / tanpa status dianggap ALPA
          let status: 'HADIR' | 'TERLAMBAT' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPENSASI' = 'ALPA';
          if (rawStatus === 'H') status = 'HADIR';
          else if (rawStatus === 'T' || rawStatus === 'TL' || rawStatus === 'TERLAMBAT') status = 'TERLAMBAT';
          else if (rawStatus === 'S') status = 'SAKIT';
          else if (rawStatus === 'I') status = 'IZIN';
          else if (rawStatus === 'A') status = 'ALPA';
          else if (rawStatus === 'D') status = 'DISPENSASI';
          else status = 'ALPA';

          attendance[`${sess.dateIso}_${sess.sessionCode}`] = status;
        }

        students.push({
          no,
          nis,
          nisn,
          nama,
          attendance,
        });
      }

      results.push({
        sheetName,
        namaKelas,
        programKeahlian,
        tahunPelajaran,
        rentangTanggal,
        sessionCount: sessions.length,
        sessions,
        studentCount: students.length,
        students,
      });
    }

    return results;
  }
}
