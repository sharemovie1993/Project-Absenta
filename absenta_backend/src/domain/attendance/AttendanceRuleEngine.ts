import { ATTENDANCE_POINTS } from '../../constants/attendance-points';

export interface GateTapItem {
  arah: string;
  status: string;
  is_terlambat?: boolean;
  waktu_tap?: Date | string | null;
}

export interface ClassTapItem {
  status: string;
  is_terlambat?: boolean;
  waktu_tap?: Date | string | null;
}

export interface CalculatedHybridResult {
  status: string;
  isLate: boolean;
  points: number;
}

/**
 * AttendanceRuleEngine (Pure Business Domain Engine)
 * Centralized Single Source of Truth for hybrid attendance status resolution and point calculations.
 * Completely pure (Zero DB I/O) for lightning fast execution and 100% deterministic results.
 */

// Kelompok status untuk penentuan status dominan harian.
// TERLAMBAT tetap dihitung sebagai kelompok hadir, dan penandanya dikembalikan lewat isLate
// supaya pemanggil lama (yang hanya mengenal HADIR/SAKIT/IZIN/ALPA) tidak salah menafsirkan.
const KELOMPOK_HADIR = ['HADIR'];
// Diurutkan dari alasan paling spesifik supaya keterangan Sakit/Izin tidak
// tertutup oleh banyaknya Alpa pada hari yang sama
const KELOMPOK_ABSEN = ['SAKIT', 'IZIN', 'DISPEN', 'ALPA'];

export class AttendanceRuleEngine {
  /**
   * Normalisasi status mentah ke status kanonik yang dipakai perhitungan.
   */
  public static normalizeStatus(status?: string | null): string | null {
    if (!status) return null;
    const raw = String(status).toUpperCase();
    if (raw === 'TEPAT_WAKTU' || raw === 'TAP_MASUK' || raw === 'TERLAMBAT') return 'HADIR';
    if (raw === 'DISPENSASI') return 'DISPEN';
    if (KELOMPOK_HADIR.includes(raw) || KELOMPOK_ABSEN.includes(raw)) return raw;
    return null;
  }

  /**
   * Pemetaan tipe izin (PermohonanIzinSiswa) ke status harian presensi.
   */
  public static mapTipeIzinToStatus(tipeIzin?: string | null): string {
    const tipe = String(tipeIzin || '').toUpperCase();
    if (tipe.includes('SAKIT')) return 'SAKIT';
    if (tipe.includes('DISPENSASI')) return 'DISPEN';
    return 'IZIN';
  }

  /**
   * Resolves hybrid attendance status across Gate, Classroom, and PKL taps.
   *
   * Aturan: surat izin/sakit yang sudah disetujui mengikat untuk hari tersebut. Bila tidak ada,
   * status harian ditentukan oleh status paling dominan (suara terbanyak antar rekam kehadiran),
   * bukan oleh satu rekam HADIR saja - supaya rekap massal "hadir semua" di satu sesi tidak
   * menutup ketidakhadiran yang tercatat di sesi atau kanal lain. Bila jumlah suara hadir dan
   * absen imbang, ketidakhadiran yang diutamakan.
   */
  public static calculateHybridStatus(
    gateTaps: GateTapItem[] = [],
    classTaps: ClassTapItem[] = [],
    pklAbsen?: { status: string } | null,
    approvedLeaveStatus?: string | null
  ): CalculatedHybridResult {
    const statusIzin = this.normalizeStatus(approvedLeaveStatus);
    if (statusIzin) {
      return {
        status: statusIzin,
        isLate: false,
        points: this.calculateAttendancePoints(statusIzin, false)
      };
    }

    const votes: Record<string, number> = {};
    const vote = (status?: string | null) => {
      const normalized = this.normalizeStatus(status);
      if (!normalized) return;
      votes[normalized] = (votes[normalized] || 0) + 1;
    };

    // Satu suara per rekam kehadiran: tiap sesi/kegiatan kelas, gerbang datang, dan PKL
    classTaps.forEach(c => vote(c.status));
    gateTaps.filter(g => g.arah !== 'PULANG').forEach(g => vote(g.status));
    if (pklAbsen) vote(pklAbsen.status);

    const hasGateLate = gateTaps.some(g => g.is_terlambat === true);
    const hasClassLate = classTaps.some(c => c.is_terlambat === true || String(c.status).toUpperCase() === 'TERLAMBAT');

    const jumlahSuara = (kelompok: string[]) => kelompok.reduce((total, s) => total + (votes[s] || 0), 0);
    const statusTerspesifik = (kelompok: string[]) => kelompok.find(s => (votes[s] || 0) > 0);

    const suaraHadir = jumlahSuara(KELOMPOK_HADIR);
    const suaraAbsen = jumlahSuara(KELOMPOK_ABSEN);

    const finalStatus = suaraHadir > suaraAbsen
      ? statusTerspesifik(KELOMPOK_HADIR)
      : statusTerspesifik(KELOMPOK_ABSEN);

    if (!finalStatus) {
      return {
        status: 'ALPA',
        isLate: false,
        points: this.calculateAttendancePoints('ALPA', false)
      };
    }

    // Keterlambatan hanya relevan bila siswa memang hadir pada hari itu
    const isLate = finalStatus === 'HADIR' && (hasGateLate || hasClassLate);

    return {
      status: finalStatus,
      isLate,
      points: this.calculateAttendancePoints(finalStatus, isLate)
    };
  }

  /**
   * Calculates attendance point weight based on status and late flags.
   */
  public static calculateAttendancePoints(status: string, isLate: boolean = false): number {
    switch (status) {
      case 'HADIR':
        return isLate ? ATTENDANCE_POINTS.HADIR_TERLAMBAT : ATTENDANCE_POINTS.HADIR_TEPAT_WAKTU;
      case 'SAKIT':
        return ATTENDANCE_POINTS.SAKIT;
      case 'IZIN':
        return ATTENDANCE_POINTS.IZIN;
      case 'ALPA':
      default:
        return ATTENDANCE_POINTS.ALPA;
    }
  }
}
