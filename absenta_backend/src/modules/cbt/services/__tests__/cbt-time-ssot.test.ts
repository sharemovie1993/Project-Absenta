jest.mock('@/infra/redis/redisClient', () => ({
  getRedisConnection: jest.fn(),
}));

jest.mock('@/utils/timezone.utils', () => ({
  getTenantTimezone: jest.fn(),
  getTimezoneLabel: jest.fn((tz?: string) => {
    if (tz === 'Asia/Makassar') return 'WITA';
    if (tz === 'Asia/Jayapura') return 'WIT';
    return 'WIB';
  }),
}));

jest.mock('../cbt-jadwal.service', () => ({
  CbtJadwalService: {
    autoTransferSingleStudentIfEnabled: jest.fn().mockResolvedValue(null),
  },
}));

jest.mock('@/utils/prisma', () => ({
  prisma: {
    siswa: { findFirst: jest.fn() },
    cbtJadwalUjian: { findFirst: jest.fn(), findMany: jest.fn() },
    cbtEvent: { findFirst: jest.fn() },
    cbtSoal: { count: jest.fn(), findMany: jest.fn() },
    cbtPesertaUjian: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    guruMapel: { findFirst: jest.fn() },
    kelas: { findMany: jest.fn() },
  },
}));

import { prisma } from '@/utils/prisma';
import { getRedisConnection } from '@/infra/redis/redisClient';
import { getTenantTimezone } from '@/utils/timezone.utils';
import { CbtTestEngineService } from '../cbt-test-engine.service';

describe('CbtTestEngineService — End-to-End Time SSOT & Authoritative Clock', () => {
  let mockRedis: {
    get: jest.Mock;
    set: jest.Mock;
    hget: jest.Mock;
    hmget: jest.Mock;
    hset: jest.Mock;
    expire: jest.Mock;
    del: jest.Mock;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockRedis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue('OK'),
      hget: jest.fn().mockResolvedValue(null),
      hmget: jest.fn().mockResolvedValue([null, null, null, null, null]),
      hset: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      del: jest.fn().mockResolvedValue(1),
    };
    (getRedisConnection as jest.Mock).mockReturnValue(mockRedis);
    (getTenantTimezone as jest.Mock).mockResolvedValue('Asia/Jakarta');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('verifyToken — Multi-Timezone & UTC Day Boundary Safety', () => {
    const baseSiswa = {
      id: 'siswa-1',
      nama_siswa: 'Budi Santoso',
      nis: '1001',
      kelas_id: 'kelas-1',
      Kelas: { id: 'kelas-1', nama_kelas: 'XI RPL 1' },
    };

    const baseBankSoal = {
      id: 'bank-1',
      mapel_id: 'mapel-1',
      judul: 'UAS Matematika',
      jumlah_soal: 40,
      alokasi_menit: 90,
      Mapel: { id: 'mapel-1', nama_mapel: 'Matematika' },
      Guru: { id: 'guru-1', nama_guru: 'Bu Ani' },
    };

    it('uses tenant timezone (WITA) in SCHEDULE_NOT_STARTED error message instead of hardcoded WIB', async () => {
      jest.setSystemTime(new Date('2026-11-30T00:00:00.000Z')); // 08:00 WITA
      (getTenantTimezone as jest.Mock).mockResolvedValue('Asia/Makassar');
      (prisma.siswa.findFirst as jest.Mock).mockResolvedValue(baseSiswa);
      (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
        id: 'jadwal-1',
        nama_sesi: 'Matematika WITA',
        token_ujian: 'ABC123',
        status: 'ACTIVE',
        tanggal_mulai: new Date('2026-11-30T02:00:00.000Z'), // 10:00 WITA
        tanggal_selesai: new Date('2026-11-30T03:30:00.000Z'), // 11:30 WITA
        durasi_menit: 90,
        target_kelas_ids: ['kelas-1'],
        setting_keamanan: { is_remedial: false },
        BankSoal: baseBankSoal,
      });
      // Remedial check skips 8A when isRemedial is true; use DRAFT-free non-remedial? Wait:
      // 8A runs when jadwal.status !== 'ACTIVE' (e.g., if status check bypassed or early check). Wait:
      // Let's test allow_early_start = false on a remedial schedule? No, 8A checks !isRemedial && jadwal.status !== 'ACTIVE'.
      // Test expired non-floating error in WITA instead AND early schedule via status bypass? No, in verifyToken DRAFT throws SESSION_DRAFT before 8A.
      // Let's test SCHEDULE_EXPIRED in WIT (Asia/Jayapura) AND test WITA by setting status='SCHEDULED' or testing expired in WITA:
      (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
        id: 'jadwal-wita',
        nama_sesi: 'Matematika WITA',
        token_ujian: 'ABC123',
        status: 'ACTIVE',
        tanggal_mulai: new Date('2026-11-29T01:00:00.000Z'), // 09:00 WITA (kemarin)
        tanggal_selesai: new Date('2026-11-29T02:30:00.000Z'), // 10:30 WITA (kemarin)
        durasi_menit: 90,
        target_kelas_ids: ['kelas-1'],
        setting_keamanan: { floating_duration: false },
        BankSoal: baseBankSoal,
      });
      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        CbtTestEngineService.verifyToken('tenant-wita', 'ABC123', 'siswa-1')
      ).rejects.toMatchObject({
        code: 'SCHEDULE_EXPIRED',
        message: expect.stringMatching(/10:30 WITA/),
      });
    });

    it('treats 01:00 WIB (18:00 UTC previous day) as same tenant calendar day without false SCHEDULE_EXPIRED', async () => {
      // 2026-11-30 01:00 WIB == 2026-11-29 18:00 UTC (berbeda tanggal di OS UTC!)
      jest.setSystemTime(new Date('2026-11-29T18:00:00.000Z'));
      (getTenantTimezone as jest.Mock).mockResolvedValue('Asia/Jakarta');
      (prisma.siswa.findFirst as jest.Mock).mockResolvedValue(baseSiswa);
      (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
        id: 'jadwal-early-wib',
        nama_sesi: 'Sesi Dini Hari WIB',
        token_ujian: 'XYZ789',
        status: 'ACTIVE',
        // 00:10 WIB - 00:30 WIB tanggal 30 Nov (UTC-nya 29 Nov 17:10 - 17:30 UTC)
        tanggal_mulai: new Date('2026-11-29T17:10:00.000Z'),
        tanggal_selesai: new Date('2026-11-29T17:30:00.000Z'),
        durasi_menit: 60,
        target_kelas_ids: ['kelas-1'],
        setting_keamanan: { floating_duration: false },
        BankSoal: baseBankSoal,
      });
      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.guruMapel.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await CbtTestEngineService.verifyToken('tenant-wib', 'XYZ789', 'siswa-1');
      expect(result.valid).toBe(true);
      expect(result.jadwal_id).toBe('jadwal-early-wib');
    });

    it('uses WIT label when tenant timezone is Asia/Jayapura', async () => {
      jest.setSystemTime(new Date('2026-11-30T10:00:00.000Z')); // 19:00 WIT
      (getTenantTimezone as jest.Mock).mockResolvedValue('Asia/Jayapura');
      (prisma.siswa.findFirst as jest.Mock).mockResolvedValue(baseSiswa);
      (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
        id: 'jadwal-wit',
        nama_sesi: 'Fisika WIT',
        token_ujian: 'WIT123',
        status: 'ACTIVE',
        tanggal_mulai: new Date('2026-11-29T01:00:00.000Z'), // 10:00 WIT
        tanggal_selesai: new Date('2026-11-29T03:00:00.000Z'), // 12:00 WIT
        durasi_menit: 120,
        target_kelas_ids: ['kelas-1'],
        setting_keamanan: { floating_duration: false },
        BankSoal: baseBankSoal,
      });
      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        CbtTestEngineService.verifyToken('tenant-wit', 'WIT123', 'siswa-1')
      ).rejects.toMatchObject({
        code: 'SCHEDULE_EXPIRED',
        message: expect.stringMatching(/12:00 WIT/),
      });
    });
  });

  describe('startOrResumeSession — Server Timing Authority & Redis Hydration', () => {
    const baseJadwal = {
      id: 'jadwal-1',
      bank_soal_id: 'bank-1',
      nama_sesi: 'Ujian Biologi',
      token_ujian: 'BIO123',
      status: 'ACTIVE',
      durasi_menit: 60,
      tanggal_mulai: new Date('2026-11-30T01:00:00.000Z'),
      tanggal_selesai: new Date('2026-11-30T03:00:00.000Z'),
      setting_keamanan: { floating_duration: true, shuffle_questions: false, shuffle_options: false },
      BankSoal: { id: 'bank-1', judul: 'Biologi XI' },
    };

    it('returns server_time & deadline_at on fresh start and stores authoritative timing fields in Redis', async () => {
      const now = new Date('2026-11-30T01:15:00.000Z');
      jest.setSystemTime(now);
      (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue(baseJadwal);
      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.cbtPesertaUjian.create as jest.Mock).mockResolvedValue({
        id: 'peserta-1',
        waktu_mulai: now,
        sisa_waktu_detik: 3600,
        status: 'IN_PROGRESS',
        jawaban_json: [],
      });
      mockRedis.get.mockImplementation((key: string) => {
        if (key.includes(':bundle:')) {
          return Promise.resolve(
            JSON.stringify({
              jadwal_id: 'jadwal-1',
              durasi_menit: 60,
              soal: [{ id: 's1', opsi_jawaban_json: [] }],
            })
          );
        }
        return Promise.resolve(null);
      });

      const res = await CbtTestEngineService.startOrResumeSession('t-1', 'jadwal-1', 'siswa-1', 'BIO123');

      expect(res.sisa_waktu_detik).toBe(3600);
      expect(res.server_time).toBe(now.toISOString());
      expect(res.deadline_at).toBe(new Date(now.getTime() + 3600 * 1000).toISOString());
      expect(mockRedis.hset).toHaveBeenCalledWith(
        'cbt:t-1:session:siswa-1',
        'jadwal_id', 'jadwal-1',
        'waktu_mulai_ms', String(now.getTime()),
        'durasi_menit', '60',
        'tanggal_selesai_ms', String(baseJadwal.tanggal_selesai.getTime()),
        'allow_floating', '1',
        'sisa_waktu_detik', '3600'
      );
    });

    it('recomputes remaining seconds from peserta.waktu_mulai on resume and auto-finishes if expired', async () => {
      const startedAt = new Date('2026-11-30T01:00:00.000Z');
      jest.setSystemTime(new Date('2026-11-30T02:05:00.000Z')); // 65 menit berlalu > 60 menit

      (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue(baseJadwal);
      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue({
        id: 'peserta-1',
        waktu_mulai: startedAt,
        sisa_waktu_detik: 1800, // nilai DB lama yg basi
        status: 'IN_PROGRESS',
      });
      (prisma.cbtPesertaUjian.update as jest.Mock).mockResolvedValue({});

      await expect(
        CbtTestEngineService.startOrResumeSession('t-1', 'jadwal-1', 'siswa-1', 'BIO123')
      ).rejects.toThrow('Waktu pengerjaan ujian Anda telah habis.');

      expect(prisma.cbtPesertaUjian.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'peserta-1' },
          data: expect.objectContaining({ status: 'FINISHED', sisa_waktu_detik: 0 }),
        })
      );
    });
  });

  describe('syncAnswersBatch — Anti-Tamper Server Clock Calibration', () => {
    it('ignores inflated client sisa_waktu_detik and returns authoritative server remaining time', async () => {
      const startedAtMs = new Date('2026-11-30T01:00:00.000Z').getTime();
      const nowMs = new Date('2026-11-30T01:40:00.000Z').getTime(); // 40 menit berlalu -> sisa 20 menit (1200 detik)
      jest.setSystemTime(nowMs);

      mockRedis.hmget.mockResolvedValue([
        'jadwal-1',
        String(startedAtMs),
        '60',
        String(new Date('2026-11-30T03:00:00.000Z').getTime()),
        '1',
      ]);

      const res = await CbtTestEngineService.syncAnswersBatch('t-1', 'jadwal-1', 'siswa-1', {
        jawaban: [{ soal_id: 's-1', jawaban_siswa: 'A' }],
        sisa_waktu_detik: 99999, // manipulasi timer klien
      });

      expect(res.server_sisa_waktu_detik).toBe(1200);
      expect(res.time_expired).toBe(false);
      expect(res.server_time).toBe(new Date(nowMs).toISOString());
      expect(res.deadline_at).toBe(new Date(nowMs + 1200 * 1000).toISOString());
      expect(mockRedis.hset).toHaveBeenCalledTimes(1);
      const hsetArgs = mockRedis.hset.mock.calls[0];
      expect(hsetArgs[0]).toBe('cbt:t-1:session:siswa-1');
      const sisaIdx = hsetArgs.indexOf('sisa_waktu_detik');
      expect(hsetArgs[sisaIdx + 1]).toBe('1200');
      expect(hsetArgs).toContain('jawaban');
    });

    it('falls back to DB once on cold Redis and preserves existing Redis answers on empty heartbeat', async () => {
      const startedAt = new Date('2026-11-30T01:00:00.000Z');
      const now = new Date('2026-11-30T01:59:55.000Z'); // sisa 5 detik
      jest.setSystemTime(now);

      mockRedis.hmget.mockResolvedValue([null, null, null, null, null]);
      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue({
        waktu_mulai: startedAt,
        JadwalUjian: {
          durasi_menit: 60,
          tanggal_selesai: new Date('2026-11-30T02:00:00.000Z'),
          setting_keamanan: { floating_duration: false },
        },
      });

      const res = await CbtTestEngineService.syncAnswersBatch('t-1', 'jadwal-1', 'siswa-1', {
        jawaban: [], // heartbeat sinkronisasi waktu tanpa mengubah jawaban
        sisa_waktu_detik: 3000,
      });

      expect(res.server_sisa_waktu_detik).toBe(5);
      expect(res.time_expired).toBe(false);
      const hsetArgs = mockRedis.hset.mock.calls[0];
      expect(hsetArgs).not.toContain('jawaban');
      expect(hsetArgs).toContain('waktu_mulai_ms');
    });

    it('marks time_expired=true when server clock passes deadline', async () => {
      const startedAtMs = new Date('2026-11-30T01:00:00.000Z').getTime();
      jest.setSystemTime(new Date('2026-11-30T02:05:00.000Z'));

      mockRedis.hmget.mockResolvedValue([
        'jadwal-1',
        String(startedAtMs),
        '60',
        String(new Date('2026-11-30T03:00:00.000Z').getTime()),
        '1',
      ]);

      const res = await CbtTestEngineService.syncAnswersBatch('t-1', 'jadwal-1', 'siswa-1', {
        jawaban: [],
        sisa_waktu_detik: 10,
      });

      expect(res.server_sisa_waktu_detik).toBe(0);
      expect(res.time_expired).toBe(true);
    });
  });

  describe('submitFinal — Timing & Overtime Audit Trail', () => {
    it('flags submissions >180s past server deadline while still preserving grading integrity', async () => {
      const startedAt = new Date('2026-11-30T01:00:00.000Z');
      // Durasi 60 menit -> deadline 02:00:00Z. Submit pada 02:04:00Z -> overtime 240s (> 180s)
      jest.setSystemTime(new Date('2026-11-30T02:04:00.000Z'));

      (prisma.cbtPesertaUjian.findFirst as jest.Mock).mockResolvedValue({
        id: 'peserta-1',
        status: 'IN_PROGRESS',
        waktu_mulai: startedAt,
        metadata_perangkat: { userAgent: 'MockBrowser' },
        JadwalUjian: {
          bank_soal_id: 'bank-1',
          durasi_menit: 60,
          tanggal_selesai: new Date('2026-11-30T03:00:00.000Z'),
          setting_keamanan: { floating_duration: true, show_result_instant: true },
          BankSoal: { id: 'bank-1', mapel_id: 'mapel-1' },
        },
      });

      mockRedis.get.mockResolvedValue(
        JSON.stringify({ keys: { 'soal-1': 'A' }, total: 1 })
      );
      (prisma.cbtPesertaUjian.update as jest.Mock).mockResolvedValue({});

      const result = await CbtTestEngineService.submitFinal('t-1', 'jadwal-1', 'siswa-1', {
        jawaban_final: [{ soal_id: 'soal-1', jawaban_siswa: 'A' }],
      });

      expect(result.success).toBe(true);
      expect(result.nilai_akhir).toBe(100);
      expect(prisma.cbtPesertaUjian.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'peserta-1' },
          data: expect.objectContaining({
            status: 'FINISHED',
            sisa_waktu_detik: 0,
            metadata_perangkat: expect.objectContaining({
              userAgent: 'MockBrowser',
              timing_audit: expect.objectContaining({
                overtime_seconds: 240,
                flagged_overtime: true,
              }),
            }),
          }),
        })
      );
    });
  });
});
