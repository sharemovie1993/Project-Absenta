import { prisma } from '@/utils/prisma';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';

export type SchoolPhaseCode =
  | 'LIBUR_RESMI'
  | 'RAMADHAN'
  | 'PASCA_ASAS'
  | 'PEKAN_P5'
  | 'UKK'
  | 'UJIAN_SEKOLAH'
  | 'CLASSMEETING'
  | 'MPLS'
  | 'RAPAT_IHT'
  | 'NON_KBM'
  | 'KBM_BLOK'
  | 'WEEKEND'
  | 'NORMAL_KBM';

export interface SchoolPhasePayload {
  date: string; // YYYY-MM-DD (Tenant local timezone)
  timezone: string;
  timezone_label: string;
  day_name: string;
  formatted_date: string;
  primary_phase: SchoolPhaseCode;
  title: string;
  subtitle: string;
  date_range: { start: string; end: string } | null;
  is_holiday: boolean;
  is_weekend: boolean;
  is_ramadhan: boolean;
  is_kbm_suspended: boolean;
  kaih_active: boolean;
  kaih_label: string | null;
  secondary_badges: string[];
}

const HARI_UPPER_BY_DOW = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
const HARI_DISPLAY_BY_DOW = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatDateId(isoYmd: string, dow: number): string {
  const [y, m, d] = isoYmd.split('-').map(Number);
  const dayLabel = HARI_DISPLAY_BY_DOW[dow] || '';
  const monthLabel = BULAN_ID[(m || 1) - 1] || '';
  return `${dayLabel}, ${d} ${monthLabel} ${y}`;
}

function classifyNonKbmPhase(nama: string): SchoolPhaseCode {
  const lower = String(nama || '').toLowerCase();
  if (lower.includes('ramadhan') || lower.includes('pesantren') || lower.includes('sanlat') || lower.includes('puasa')) {
    return 'RAMADHAN';
  }
  if (lower.includes('asas') || lower.includes('pasca') || lower.includes('remedial') || lower.includes('pengolahan') || lower.includes('rapor')) {
    if (lower.includes('classmeeting') && !lower.includes('asas') && !lower.includes('pengolahan')) {
      return 'CLASSMEETING';
    }
    return 'PASCA_ASAS';
  }
  if (lower.includes('p5') || lower.includes('projek') || lower.includes('kokurikuler')) return 'PEKAN_P5';
  if (lower.includes('ukk') || lower.includes('uji kompetensi')) return 'UKK';
  if (lower.includes('ujian sekolah') || lower.includes('ujian praktik')) return 'UJIAN_SEKOLAH';
  if (lower.includes('classmeeting') || lower.includes('lomba') || lower.includes('hut') || lower.includes('ldks') || lower.includes('phbi') || lower.includes('phbn')) {
    return 'CLASSMEETING';
  }
  if (lower.includes('mpls')) return 'MPLS';
  if (lower.includes('rapat') || lower.includes('iht') || lower.includes('workshop')) return 'RAPAT_IHT';
  return 'NON_KBM';
}

export class SchoolPhaseService {
  /**
   * SSoT Resolver Fase Operasional Sekolah Hari Ini (WIB) untuk SELURUH Role.
   * Menggabungkan: KalenderAkademik (Libur), AbsensiKejadianKhusus (Libur Global),
   * PeriodeOperasionalKbm (Non-KBM / Ramadhan / KBM Blok), KAIH_PROGRAM_CONFIG (Ramadhan),
   * dan hari efektif sekolah (tenant.hari_sekolah).
   */
  static async getActivePhase(tenantId: string): Promise<SchoolPhasePayload> {
    const tenantTz = await getTenantTimezone(tenantId);
    const nowParts = getTenantNowParts(tenantTz);
    const todayStr = nowParts.dateStr;
    const dow = nowParts.dayOfWeek;
    const todayHari = HARI_UPPER_BY_DOW[dow] || 'SENIN';
    const dayName = HARI_DISPLAY_BY_DOW[dow] || 'Senin';
    const formattedDate = formatDateId(todayStr, dow);

    const startOfDayUtc = new Date(`${todayStr}T00:00:00.000Z`);
    const endOfDayUtc = new Date(`${todayStr}T23:59:59.999Z`);

    const [tenant, kalenderLibur, kejadianLibur, activePeriods, kaihConfigRow] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { hari_sekolah: true },
      }),
      prisma.kalenderAkademik.findFirst({
        where: {
          tenant_id: tenantId,
          jenis: { contains: 'LIBUR', mode: 'insensitive' },
          tanggal_mulai: { lte: endOfDayUtc },
          tanggal_selesai: { gte: startOfDayUtc },
        },
        select: {
          judul: true,
          jenis: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
        },
        orderBy: { tanggal_mulai: 'asc' },
      }),
      prisma.absensiKejadianKhusus.findFirst({
        where: {
          tenant_id: tenantId,
          mode_kejadian: 'LIBUR',
          kelas_id: null,
          tanggal: { gte: startOfDayUtc, lte: endOfDayUtc },
        },
        select: { keterangan: true, tanggal: true },
      }),
      prisma.periodeOperasionalKbm.findMany({
        where: {
          tenant_id: tenantId,
          aktif: true,
          tanggal_mulai: { lte: endOfDayUtc },
          tanggal_selesai: { gte: startOfDayUtc },
        },
        select: {
          id: true,
          nama: true,
          tipe: true,
          kelompok_aktif: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
          target_semua_kelas: true,
          keterangan: true,
        },
        orderBy: { created_at: 'desc' },
      }),
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: 'KAIH_PROGRAM_CONFIG' },
        orderBy: { updated_at: 'desc' },
      }),
    ]);

    const hariSekolah: string[] =
      Array.isArray(tenant?.hari_sekolah) && tenant.hari_sekolah.length > 0
        ? tenant.hari_sekolah.map((h) => String(h).trim().toUpperCase())
        : ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'];

    const isWeekend = !hariSekolah.includes(todayHari);

    // Parse konfigurasi 7 KAIH (termasuk jadwal Ramadhan bila aktif)
    let kaihActive = false;
    let kaihLabel: string | null = null;
    let kaihIsRamadhan = false;
    let kaihRange: { start: string; end: string } | null = null;

    if (kaihConfigRow?.value) {
      try {
        const parsed = JSON.parse(kaihConfigRow.value);
        const isActiveFlag = Boolean(parsed?.is_active);
        const startStr = parsed?.start_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.start_date) ? parsed.start_date : null;
        const endStr = parsed?.end_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.end_date) ? parsed.end_date : null;
        const inWindow = (!startStr || todayStr >= startStr) && (!endStr || todayStr <= endStr);
        if (isActiveFlag && inWindow) {
          kaihActive = true;
          kaihLabel = String(parsed?.program_label || 'Gerakan 7 Kebiasaan Anak Indonesia Hebat').trim();
          const lblLower = kaihLabel.toLowerCase();
          if (lblLower.includes('ramadhan') || lblLower.includes('puasa') || lblLower.includes('ramadan')) {
            kaihIsRamadhan = true;
            if (startStr && endStr) {
              kaihRange = { start: startStr, end: endStr };
            }
          }
        }
      } catch {
        // ignore invalid JSON
      }
    }

    const nonKbmPeriods = activePeriods.filter((p) => String(p.tipe).toUpperCase() === 'NON_KBM');
    const blokPeriod = activePeriods.find((p) => String(p.tipe).toUpperCase() === 'KBM_BLOK') || null;
    const ramadhanPeriod =
      nonKbmPeriods.find((p) => classifyNonKbmPhase(p.nama) === 'RAMADHAN') || null;
    const primaryNonKbm = ramadhanPeriod || nonKbmPeriods[0] || null;

    const isRamadhan = Boolean(ramadhanPeriod || kaihIsRamadhan);
    const secondaryBadges: string[] = [];

    // 1. PRIORITAS TERTINGGI: HARI LIBUR RESMI / LIBUR SEMESTER
    if (kalenderLibur || kejadianLibur) {
      const title =
        kalenderLibur?.judul?.trim() ||
        kejadianLibur?.keterangan?.trim() ||
        'Hari Libur Resmi Sekolah';
      const range = kalenderLibur
        ? {
            start: new Date(kalenderLibur.tanggal_mulai).toISOString().slice(0, 10),
            end: new Date(kalenderLibur.tanggal_selesai || kalenderLibur.tanggal_mulai)
              .toISOString()
              .slice(0, 10),
          }
        : { start: todayStr, end: todayStr };

      if (isRamadhan) secondaryBadges.push('Bulan Ramadhan');
      if (kaihActive) secondaryBadges.push('Program 7 KAIH Aktif');

      return {
        date: todayStr,
        timezone: nowParts.timezone,
        timezone_label: nowParts.tzLabel,
        day_name: dayName,
        formatted_date: formattedDate,
        primary_phase: 'LIBUR_RESMI',
        title,
        subtitle:
          'Seluruh kegiatan KBM, presensi harian, dan auto-alpa dinonaktifkan otomatis selama hari libur resmi sekolah.',
        date_range: range,
        is_holiday: true,
        is_weekend: isWeekend,
        is_ramadhan: isRamadhan,
        is_kbm_suspended: true,
        kaih_active: kaihActive,
        kaih_label: kaihLabel,
        secondary_badges: secondaryBadges,
      };
    }

    // 2. PRIORITAS KEDUA: FASE RAMADHAN (Pesantren Kilat / 7 KAIH Ramadhan)
    if (isRamadhan && !isWeekend) {
      const title = ramadhanPeriod?.nama || kaihLabel || 'Kegiatan Amaliah & Pesantren Kilat Ramadhan';
      const subtitle = ramadhanPeriod
        ? ramadhanPeriod.keterangan ||
          'KBM reguler dijeda selama kegiatan Pesantren Kilat Ramadhan (bebas alpa). Fokus pada pembinaan karakter & ibadah.'
        : 'Program 7 Kebiasaan Anak Indonesia Hebat edisi Ramadhan sedang berlangsung. Pastikan jurnal harian siswa terpantau.';
      const range = ramadhanPeriod
        ? {
            start: new Date(ramadhanPeriod.tanggal_mulai).toISOString().slice(0, 10),
            end: new Date(ramadhanPeriod.tanggal_selesai).toISOString().slice(0, 10),
          }
        : kaihRange;

      if (kaihActive) secondaryBadges.push('7 KAIH Aktif');
      if (ramadhanPeriod) secondaryBadges.push('KBM Reguler Dijeda');

      return {
        date: todayStr,
        timezone: nowParts.timezone,
        timezone_label: nowParts.tzLabel,
        day_name: dayName,
        formatted_date: formattedDate,
        primary_phase: 'RAMADHAN',
        title,
        subtitle,
        date_range: range,
        is_holiday: false,
        is_weekend: false,
        is_ramadhan: true,
        is_kbm_suspended: Boolean(ramadhanPeriod),
        kaih_active: kaihActive,
        kaih_label: kaihLabel,
        secondary_badges: secondaryBadges,
      };
    }

    // 3. PRIORITAS KETIGA: HARI LIBUR AKHIR PEKAN (Di luar hari_sekolah)
    if (isWeekend) {
      if (isRamadhan) secondaryBadges.push('Bulan Ramadhan');
      if (primaryNonKbm && !ramadhanPeriod) secondaryBadges.push(primaryNonKbm.nama);
      if (kaihActive) secondaryBadges.push('7 KAIH Tetap Bisa Diisi');

      return {
        date: todayStr,
        timezone: nowParts.timezone,
        timezone_label: nowParts.tzLabel,
        day_name: dayName,
        formatted_date: formattedDate,
        primary_phase: 'WEEKEND',
        title: `Hari Libur Akhir Pekan (${dayName})`,
        subtitle:
          'Tidak ada jadwal KBM dan presensi wajib hari ini. Selamat beristirahat — seluruh layanan laporan & pengisian nilai tetap dapat diakses.',
        date_range: null,
        is_holiday: true,
        is_weekend: true,
        is_ramadhan: isRamadhan,
        is_kbm_suspended: true,
        kaih_active: kaihActive,
        kaih_label: kaihLabel,
        secondary_badges: secondaryBadges,
      };
    }

    // 4. PRIORITAS KEEMPAT: PERIODE NON-KBM AKTIF (Pasca-ASAS, Pekan P5, UKK, Classmeeting, MPLS, dll.)
    if (primaryNonKbm) {
      const code = classifyNonKbmPhase(primaryNonKbm.nama);
      if (kaihActive) secondaryBadges.push('7 KAIH Aktif');

      return {
        date: todayStr,
        timezone: nowParts.timezone,
        timezone_label: nowParts.tzLabel,
        day_name: dayName,
        formatted_date: formattedDate,
        primary_phase: code,
        title: primaryNonKbm.nama,
        subtitle:
          primaryNonKbm.keterangan ||
          'Jadwal KBM reguler ditangguhkan sementara sesuai periode operasional sekolah dan tidak dihitung alpa.',
        date_range: {
          start: new Date(primaryNonKbm.tanggal_mulai).toISOString().slice(0, 10),
          end: new Date(primaryNonKbm.tanggal_selesai).toISOString().slice(0, 10),
        },
        is_holiday: false,
        is_weekend: false,
        is_ramadhan: isRamadhan,
        is_kbm_suspended: true,
        kaih_active: kaihActive,
        kaih_label: kaihLabel,
        secondary_badges: secondaryBadges,
      };
    }

    // 5. PRIORITAS KELIMA: KBM SISTEM BLOK
    if (blokPeriod) {
      const kelompok = blokPeriod.kelompok_aktif ? String(blokPeriod.kelompok_aktif).toUpperCase() : '';
      return {
        date: todayStr,
        timezone: nowParts.timezone,
        timezone_label: nowParts.tzLabel,
        day_name: dayName,
        formatted_date: formattedDate,
        primary_phase: 'KBM_BLOK',
        title: `${blokPeriod.nama}${kelompok ? ` (Blok ${kelompok})` : ''}`,
        subtitle: `KBM Sistem Blok aktif: hanya mata pelajaran kelompok ${kelompok || 'terpilih'} yang terjadwal pada periode ini.`,
        date_range: {
          start: new Date(blokPeriod.tanggal_mulai).toISOString().slice(0, 10),
          end: new Date(blokPeriod.tanggal_selesai).toISOString().slice(0, 10),
        },
        is_holiday: false,
        is_weekend: false,
        is_ramadhan: isRamadhan,
        is_kbm_suspended: false,
        kaih_active: kaihActive,
        kaih_label: kaihLabel,
        secondary_badges: kaihActive ? ['7 KAIH Aktif'] : [],
      };
    }

    // 6. DEFAULT: HARI KBM REGULER
    return {
      date: todayStr,
      timezone: nowParts.timezone,
      timezone_label: nowParts.tzLabel,
      day_name: dayName,
      formatted_date: formattedDate,
      primary_phase: 'NORMAL_KBM',
      title: 'Hari Belajar Efektif (KBM Reguler)',
      subtitle: 'Kegiatan Belajar Mengajar berjalan normal sesuai jadwal.',
      date_range: null,
      is_holiday: false,
      is_weekend: false,
      is_ramadhan: false,
      is_kbm_suspended: false,
      kaih_active: kaihActive,
      kaih_label: kaihLabel,
      secondary_badges: [],
    };
  }
}
