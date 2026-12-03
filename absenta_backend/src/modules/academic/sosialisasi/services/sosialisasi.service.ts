import { prisma } from '../../../../utils/prisma';

export interface RapatSosialisasiSession {
  id: string;
  tenant_id: string;
  nama_acara: string;
  tanggal: string; // YYYY-MM-DD
  waktu_mulai: string; // HH:mm
  waktu_selesai: string; // HH:mm
  tempat: string;
  pimpinan_rapat: string;
  notulis: string;
  agenda: string[];
  notulen_hasil: string;
  status: 'AKTIF' | 'SELESAI';
  qr_token: string;
  created_at: string;
  updated_at: string;
}

export interface RapatAttendeeItem {
  guru_id: string;
  nama_guru: string;
  nip: string;
  mapel_jabatan: string;
  no_hp?: string;
  is_hadir: boolean;
  waktu_hadir?: string; // ISO
  metode_scan?: 'QR_MANDIRI' | 'SCANNER_PANITIA' | 'MANUAL';
  catatan?: string;
}

export class SosialisasiService {
  private static SESSION_CONFIG_PREFIX = 'rapat_sosialisasi_active';
  private static ATTENDEES_CONFIG_PREFIX = 'rapat_sosialisasi_attendees_';

  /**
   * Memeriksa apakah suatu sesi rapat sosialisasi sedang berlangsung secara jadwal (WIB).
   * Rapat dianggap aktif/berlangsung jika:
   * 1. Status sesi adalah 'AKTIF'
   * 2. Tanggal sesi sama dengan tanggal hari ini (WIB)
   * 3. Waktu sekarang (WIB) berada di antara (waktu_mulai - 30 menit) s/d (waktu_selesai + 30 menit)
   */
  static isSessionInSchedule(session: RapatSosialisasiSession | null | undefined): boolean {
    if (!session || session.status !== 'AKTIF') return false;
    if (!session.tanggal) return false;

    const now = new Date();
    // YYYY-MM-DD WIB
    const nowWibDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
    if (session.tanggal !== nowWibDate) return false;

    // Jam WIB
    const nowWibTime = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now).replace('.', ':');

    const [curH, curM] = nowWibTime.split(':').map(Number);
    const curMinutes = (curH || 0) * 60 + (curM || 0);

    const [startH, startM] = (session.waktu_mulai || '08:00').split(':').map(Number);
    const [endH, endM] = (session.waktu_selesai || '11:30').split(':').map(Number);
    const startMinutes = (startH || 0) * 60 + (startM || 0);
    const endMinutes = (endH || 0) * 60 + (endM || 0);

    const EARLY_BUFFER = 30; // 30 menit sebelum mulai untuk persiapan presensi
    const LATE_BUFFER = 30;  // 30 menit setelah selesai untuk toleransi

    return curMinutes >= (startMinutes - EARLY_BUFFER) && curMinutes <= (endMinutes + LATE_BUFFER);
  }

  /**
   * Mengambil sesi rapat sosialisasi aktif untuk tenant.
   * Jika belum ada sesi, inisialisasi sesi default hari ini secara otomatis.
   */
  static async getActiveSession(tenantId: string): Promise<{
    session: RapatSosialisasiSession;
    is_in_schedule: boolean;
    stats: { totalGuru: number; hadirCount: number; belumHadirCount: number; persentaseHadir: number };
    attendees: RapatAttendeeItem[];
  }> {
    const configKey = `${this.SESSION_CONFIG_PREFIX}`;
    let configRow = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: configKey },
    });

    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

    let session: RapatSosialisasiSession;

    if (!configRow) {
      // Ambil nama pimpinan default (Kepala Sekolah)
      const kepsek = await prisma.guru.findFirst({
        where: {
          tenant_id: tenantId,
          OR: [
            { jenis_ptk: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
            { jabatan: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
          ],
        },
        select: { nama_guru: true },
      });

      const defaultSessionId = `sosialisasi-${Date.now().toString(36)}`;
      const defaultToken = `SOSIALISASI-ABSENTA-${Date.now().toString(36).toUpperCase()}`;

      session = {
        id: defaultSessionId,
        tenant_id: tenantId,
        nama_acara: 'Sosialisasi & Bimbingan Teknis Penggunaan Platform Absenta',
        tanggal: todayStr,
        waktu_mulai: '08:00',
        waktu_selesai: '11:30',
        tempat: 'Ruang Rapat Guru / Aula Sekolah',
        pimpinan_rapat: kepsek?.nama_guru || 'Kepala Sekolah / Tim Sosialisasi',
        notulis: 'Panitia Sosialisasi Platform',
        agenda: [
          'Pengenalan Arsitektur & Manfaat Ekosistem Platform Absenta',
          'Alur Presensi Digital Guru & Siswa Real-Time (RFID & Mobile)',
          'Pengisian Jurnal KBM, Rekapitulasi Presensi, & Agenda Kelas',
          'Simulasi Pelaksanaan Asesmen CBT & Sinkronisasi Nilai Rapor',
          'Sesi Tanya Jawab, Praktik Langsung Guru, dan Komitmen Bersama',
        ],
        notulen_hasil: '',
        status: 'AKTIF',
        qr_token: defaultToken,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: configKey,
          value: JSON.stringify(session),
          description: 'Sesi Aktif Rapat Sosialisasi Penggunaan Platform',
        },
      });
    } else {
      try {
        session = JSON.parse(configRow.value);
      } catch {
        session = {
          id: `sosialisasi-${Date.now().toString(36)}`,
          tenant_id: tenantId,
          nama_acara: 'Sosialisasi & Bimbingan Teknis Penggunaan Platform Absenta',
          tanggal: todayStr,
          waktu_mulai: '08:00',
          waktu_selesai: '11:30',
          tempat: 'Ruang Rapat Guru / Aula Sekolah',
          pimpinan_rapat: 'Kepala Sekolah / Tim Sosialisasi',
          notulis: 'Panitia Sosialisasi Platform',
          agenda: [
            'Pengenalan Arsitektur & Manfaat Ekosistem Platform Absenta',
            'Alur Presensi Digital Guru & Siswa Real-Time (RFID & Mobile)',
            'Pengisian Jurnal KBM, Rekapitulasi Presensi, & Agenda Kelas',
            'Simulasi Pelaksanaan Asesmen CBT & Sinkronisasi Nilai Rapor',
            'Sesi Tanya Jawab, Praktik Langsung Guru, dan Komitmen Bersama',
          ],
          notulen_hasil: '',
          status: 'AKTIF',
          qr_token: `SOSIALISASI-ABSENTA-${Date.now().toString(36).toUpperCase()}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }
    }

    // ── AUTO-EXPIRY ENGINE: Deteksi sesi yang sudah lewat hari atau jam ──
    // Mencegah banner sosialisasi menggantung secara permanen jika rapat sudah selesai.
    const nowWibDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const isPastDate = Boolean(session.tanggal && session.tanggal < nowWibDate);

    const nowWibTime = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date()).replace('.', ':');
    const [curH, curM] = nowWibTime.split(':').map(Number);
    const curMinutes = (curH || 0) * 60 + (curM || 0);
    const [endH, endM] = (session.waktu_selesai || '11:30').split(':').map(Number);
    const endMinutes = (endH || 0) * 60 + (endM || 0);
    const isPastTime = Boolean(session.tanggal === nowWibDate && curMinutes > (endMinutes + 60));

    if (session.status === 'AKTIF' && (isPastDate || isPastTime)) {
      session.status = 'SELESAI';
      session.updated_at = new Date().toISOString();
      if (configRow) {
        await prisma.config.update({
          where: { id: configRow.id },
          data: { value: JSON.stringify(session) },
        }).catch(() => null);
      }
    }

    // Ambil daftar seluruh guru aktif dari database
    const allGurus = await prisma.guru.findMany({
      where: {
        tenant_id: tenantId,
      },
      select: {
        id: true,
        nama_guru: true,
        nip: true,
        nuptk: true,
        nik: true,
        jabatan: true,
        jenis_ptk: true,
        no_hp: true,
        GuruMapel: {
          select: {
            Mapel: { select: { nama_mapel: true } },
          },
          take: 1,
        },
      },
      orderBy: { nama_guru: 'asc' },
    });

    // Ambil data kehadiran yang tersimpan untuk sesi ini
    const attendeesConfigKey = `${this.ATTENDEES_CONFIG_PREFIX}${session.id}`;
    const attendeesRow = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: attendeesConfigKey },
    });

    let savedAttendanceMap: Record<string, Partial<RapatAttendeeItem>> = {};
    if (attendeesRow?.value) {
      try {
        savedAttendanceMap = JSON.parse(attendeesRow.value);
      } catch {
        savedAttendanceMap = {};
      }
    }

    const attendees: RapatAttendeeItem[] = allGurus.map((g: any) => {
      const saved = savedAttendanceMap[g.id];
      const nipVal = g.nip || g.nuptk || g.nik || '-';
      const mapelName = g.GuruMapel?.[0]?.Mapel?.nama_mapel;
      const mapelOrJabatan = mapelName || g.jabatan || g.jenis_ptk || 'Tenaga Pendidik';
      const phoneVal = g.no_hp || '';

      return {
        guru_id: g.id,
        nama_guru: g.nama_guru,
        nip: nipVal,
        mapel_jabatan: mapelOrJabatan,
        no_hp: phoneVal,
        is_hadir: Boolean(saved?.is_hadir),
        waktu_hadir: saved?.waktu_hadir,
        metode_scan: saved?.metode_scan,
        catatan: saved?.catatan,
      };
    });

    const totalGuru = attendees.length;
    const hadirCount = attendees.filter((a) => a.is_hadir).length;
    const belumHadirCount = totalGuru - hadirCount;
    const persentaseHadir = totalGuru > 0 ? Math.round((hadirCount / totalGuru) * 100) : 0;
    const isInSchedule = this.isSessionInSchedule(session);

    return {
      session,
      is_in_schedule: isInSchedule,
      stats: {
        totalGuru,
        hadirCount,
        belumHadirCount,
        persentaseHadir,
      },
      attendees,
    };
  }

  /**
   * Menyimpan / memperbarui metadata sesi rapat sosialisasi & notulen
   */
  static async updateSession(
    tenantId: string,
    payload: Partial<RapatSosialisasiSession>
  ): Promise<RapatSosialisasiSession> {
    const configKey = `${this.SESSION_CONFIG_PREFIX}`;
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: configKey },
    });

    let current: RapatSosialisasiSession;
    if (existing?.value) {
      try {
        current = JSON.parse(existing.value);
      } catch {
        current = {} as any;
      }
    } else {
      current = {} as any;
    }

    const updated: RapatSosialisasiSession = {
      ...current,
      ...payload,
      tenant_id: tenantId,
      updated_at: new Date().toISOString(),
    };

    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value: JSON.stringify(updated) },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: configKey,
          value: JSON.stringify(updated),
          description: 'Sesi Aktif Rapat Sosialisasi Penggunaan Platform',
        },
      });
    }

    return updated;
  }

  // In-memory write serialization lock per (tenantId:sessionId) untuk mencegah race condition
  // lost-update saat puluhan/ratusan guru scan QR secara bersamaan ke 1 JSON Config.
  private static attendanceWriteLocks = new Map<string, Promise<unknown>>();

  private static async withSessionWriteLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
    const prev = this.attendanceWriteLocks.get(lockKey) || Promise.resolve();
    const next = prev.then(task, task);
    const tail = next.then(
      () => undefined,
      () => undefined
    );
    this.attendanceWriteLocks.set(lockKey, tail);
    try {
      return await next;
    } finally {
      if (this.attendanceWriteLocks.get(lockKey) === tail) {
        this.attendanceWriteLocks.delete(lockKey);
      }
    }
  }

  /**
   * Mencatat kehadiran seorang guru (oleh Panitia atau Toggle Manual)
   */
  static async recordTeacherAttendance(
    tenantId: string,
    params: {
      sessionId: string;
      guruId: string;
      isHadir: boolean;
      metodeScan?: 'QR_MANDIRI' | 'SCANNER_PANITIA' | 'MANUAL';
      catatan?: string;
    }
  ): Promise<RapatAttendeeItem> {
    const lockKey = `${tenantId}:${params.sessionId}`;
    const nowIso = await this.withSessionWriteLock(lockKey, async () => {
      const attendeesConfigKey = `${this.ATTENDEES_CONFIG_PREFIX}${params.sessionId}`;
      const existing = await prisma.config.findFirst({
        where: { tenant_id: tenantId, key: attendeesConfigKey },
      });

      let attendanceMap: Record<string, Partial<RapatAttendeeItem>> = {};
      if (existing?.value) {
        try {
          attendanceMap = JSON.parse(existing.value);
        } catch {
          attendanceMap = {};
        }
      }

      const timestampIso = new Date().toISOString();

      if (params.isHadir) {
        attendanceMap[params.guruId] = {
          guru_id: params.guruId,
          is_hadir: true,
          waktu_hadir: attendanceMap[params.guruId]?.waktu_hadir || timestampIso,
          metode_scan: params.metodeScan || 'MANUAL',
          catatan: params.catatan || 'Hadir pada rapat sosialisasi',
        };
      } else {
        delete attendanceMap[params.guruId];
      }

      const updatedJson = JSON.stringify(attendanceMap);

      if (existing) {
        await prisma.config.update({
          where: { id: existing.id },
          data: { value: updatedJson },
        });
      } else {
        await prisma.config.create({
          data: {
            tenant_id: tenantId,
            key: attendeesConfigKey,
            value: updatedJson,
            description: `Data Kehadiran Sesi Rapat Sosialisasi ${params.sessionId}`,
          },
        });
      }

      return attendanceMap[params.guruId]?.waktu_hadir || timestampIso;
    });

    // Ambil data profil peserta untuk respons (Guru atau Siswa)
    const guru = await prisma.guru.findFirst({
      where: { id: params.guruId, tenant_id: tenantId },
      select: {
        id: true,
        nama_guru: true,
        nip: true,
        nuptk: true,
        jabatan: true,
        jenis_ptk: true,
        GuruMapel: {
          select: { Mapel: { select: { nama_mapel: true } } },
          take: 1,
        },
      },
    });

    let namaPeserta = 'Peserta';
    let nipOrNisn = '-';
    let mapelOrJabatan = 'Tenaga Pendidik / Staf';

    if (guru) {
      namaPeserta = guru.nama_guru;
      nipOrNisn = guru.nip || guru.nuptk || '-';
      mapelOrJabatan =
        guru.GuruMapel?.[0]?.Mapel?.nama_mapel || guru.jabatan || guru.jenis_ptk || 'Tenaga Pendidik';
    } else {
      const siswa = await prisma.siswa.findFirst({
        where: { id: params.guruId, tenant_id: tenantId },
        select: {
          id: true,
          nama_siswa: true,
          nisn: true,
          nis: true,
          Kelas: { select: { nama_kelas: true } },
        },
      });
      if (siswa) {
        namaPeserta = siswa.nama_siswa;
        nipOrNisn = siswa.nisn || siswa.nis || '-';
        mapelOrJabatan = `Siswa (${siswa.Kelas?.nama_kelas || 'Kelas'})`;
      }
    }

    return {
      guru_id: params.guruId,
      nama_guru: namaPeserta,
      nip: nipOrNisn,
      mapel_jabatan: mapelOrJabatan,
      is_hadir: params.isHadir,
      waktu_hadir: params.isHadir ? nowIso : undefined,
      metode_scan: params.metodeScan || 'MANUAL',
      catatan: params.catatan,
    };
  }

  /**
   * Konfirmasi Kehadiran Mandiri oleh Guru via Scan QR Cetak (Public Portal)
   */
  static async selfAttendViaQr(
    tenantId: string,
    params: {
      qrToken: string;
      guruIdOrNip: string;
    }
  ): Promise<{
    success: boolean;
    message: string;
    guru: { id: string; nama: string; nip: string; jabatan: string; waktuHadir: string };
  }> {
    const configKey = `${this.SESSION_CONFIG_PREFIX}`;
    const sessionRow = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: configKey },
    });

    if (!sessionRow) {
      throw new Error('Sesi rapat sosialisasi tidak ditemukan atau belum diaktifkan.');
    }

    const session: RapatSosialisasiSession = JSON.parse(sessionRow.value);

    // Validasi token QR cetak
    if (session.qr_token !== params.qrToken) {
      throw new Error('Kode QR presensi tidak valid atau telah kadaluarsa. Silakan scan ulang kode QR terbaru.');
    }

    if (session.status === 'SELESAI') {
      throw new Error('Sesi rapat sosialisasi ini telah ditutup/selesai oleh panitia.');
    }

    // Cari guru atau siswa berdasarkan ID, NIP, NISN, NIK, atau NUPTK
    let attendeeId = '';
    let attendeeNama = '';
    let attendeeNip = '';
    let attendeeJabatan = '';

    const guru = await prisma.guru.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          { id: params.guruIdOrNip },
          { nip: params.guruIdOrNip },
          { nuptk: params.guruIdOrNip },
          { nik: params.guruIdOrNip },
        ],
      },
      select: {
        id: true,
        nama_guru: true,
        nip: true,
        nuptk: true,
        jabatan: true,
        jenis_ptk: true,
        GuruMapel: {
          select: { Mapel: { select: { nama_mapel: true } } },
          take: 1,
        },
      },
    });

    if (guru) {
      attendeeId = guru.id;
      attendeeNama = guru.nama_guru;
      attendeeNip = guru.nip || guru.nuptk || '-';
      attendeeJabatan =
        guru.GuruMapel?.[0]?.Mapel?.nama_mapel || guru.jabatan || guru.jenis_ptk || 'Tenaga Pendidik';
    } else {
      const siswa = await prisma.siswa.findFirst({
        where: {
          tenant_id: tenantId,
          OR: [
            { id: params.guruIdOrNip },
            { nisn: params.guruIdOrNip },
            { nis: params.guruIdOrNip },
            { nik: params.guruIdOrNip },
          ],
        },
        select: {
          id: true,
          nama_siswa: true,
          nisn: true,
          nis: true,
          Kelas: { select: { nama_kelas: true } },
        },
      });

      if (!siswa) {
        throw new Error('Data peserta tidak ditemukan. Pastikan Anda memilih nama atau memasukkan NIP/NISN yang benar.');
      }

      attendeeId = siswa.id;
      attendeeNama = siswa.nama_siswa;
      attendeeNip = siswa.nisn || siswa.nis || '-';
      attendeeJabatan = `Siswa (${siswa.Kelas?.nama_kelas || 'Kelas'})`;
    }

    // Catat kehadiran peserta
    const recorded = await this.recordTeacherAttendance(tenantId, {
      sessionId: session.id,
      guruId: attendeeId,
      isHadir: true,
      metodeScan: 'QR_MANDIRI',
      catatan: 'Scan mandiri melalui Lembar QR Cetak Sosialisasi',
    });

    return {
      success: true,
      message: `Terima kasih! Kehadiran ${attendeeNama} pada Rapat Sosialisasi Platform telah berhasil dicatat.`,
      guru: {
        id: attendeeId,
        nama: attendeeNama,
        nip: attendeeNip,
        jabatan: attendeeJabatan,
        waktuHadir: recorded.waktu_hadir || new Date().toISOString(),
      },
    };
  }

  /**
   * Reset / Buka Sesi Rapat Sosialisasi Baru
   */
  static async resetNewSession(
    tenantId: string,
    namaAcara?: string
  ): Promise<RapatSosialisasiSession> {
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const newSessionId = `sosialisasi-${Date.now().toString(36)}`;
    const newQrToken = `SOSIALISASI-ABSENTA-${Date.now().toString(36).toUpperCase()}`;

    const newSession: RapatSosialisasiSession = {
      id: newSessionId,
      tenant_id: tenantId,
      nama_acara: namaAcara || 'Sosialisasi & Bimbingan Teknis Penggunaan Platform Absenta',
      tanggal: todayStr,
      waktu_mulai: '08:00',
      waktu_selesai: '11:30',
      tempat: 'Ruang Rapat Guru / Aula Sekolah',
      pimpinan_rapat: 'Kepala Sekolah / Tim Pengembang Platform',
      notulis: 'Panitia Sosialisasi Platform',
      agenda: [
        'Pengenalan Arsitektur & Manfaat Ekosistem Platform Absenta',
        'Alur Presensi Digital Guru & Siswa Real-Time (RFID & Mobile)',
        'Pengisian Jurnal KBM, Rekapitulasi Presensi, & Agenda Kelas',
        'Simulasi Pelaksanaan Asesmen CBT & Sinkronisasi Nilai Rapor',
        'Sesi Tanya Jawab, Praktik Langsung Guru, dan Komitmen Bersama',
      ],
      notulen_hasil: '',
      status: 'AKTIF',
      qr_token: newQrToken,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const configKey = `${this.SESSION_CONFIG_PREFIX}`;
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: configKey },
    });

    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value: JSON.stringify(newSession) },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: configKey,
          value: JSON.stringify(newSession),
          description: 'Sesi Aktif Rapat Sosialisasi Penggunaan Platform',
        },
      });
    }

    return newSession;
  }
}
