jest.mock('@/utils/prisma', () => ({
  prisma: {
    periodeOperasionalKbm: {
      findMany: jest.fn(),
    },
    cbtEvent: {
      findMany: jest.fn(),
    },
    tahunPelajaran: {
      findFirst: jest.fn(),
    },
    mapel: {
      findMany: jest.fn(),
    },
    strukturKurikulum: {
      findMany: jest.fn(),
    },
    kelas: {
      findMany: jest.fn(),
    },
  },
}));

import { prisma } from '@/utils/prisma';
import {
  extractCbtEventExamDates,
  classifyMapelKelompok,
  resolveKbmOperationalFilter,
} from '../kbm-operational-period.helper';

const mockPrisma = prisma as any;

describe('kbm-operational-period.helper (SSOT PKL, KBM Blok & CBT Auto-Sync)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.periodeOperasionalKbm.findMany.mockResolvedValue([]);
    mockPrisma.cbtEvent.findMany.mockResolvedValue([]);
    mockPrisma.tahunPelajaran.findFirst.mockResolvedValue({ id: 'tp-1' });
    mockPrisma.mapel.findMany.mockResolvedValue([]);
    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([]);
    mockPrisma.kelas.findMany.mockResolvedValue([
      { id: 'kls-x', tingkat: 10 },
      { id: 'kls-xi', tingkat: 11 },
      { id: 'kls-xii', tingkat: 12 },
    ]);
  });

  describe('extractCbtEventExamDates', () => {
    it('mengekstrak, menduplikasi-bersih, dan mengurutkan tanggal dari days_config', () => {
      const dates = extractCbtEventExamDates({
        days_config: [
          { tanggal: '2026-12-03' },
          { date: '2026-12-01T00:00:00.000Z' },
          { tanggal: '2026-12-01' },
          { tanggal: 'invalid-date' },
        ],
      });
      expect(dates).toEqual(['2026-12-01', '2026-12-03']);
    });

    it('fallback ke matrix_draft.days jika days_config kosong', () => {
      const dates = extractCbtEventExamDates({
        days_config: [],
        matrix_draft: { days: [{ tanggal: '2026-12-05' }] },
      });
      expect(dates).toEqual(['2026-12-05']);
    });
  });

  describe('classifyMapelKelompok', () => {
    it('mengklasifikasikan mapel produktif, umum, dan muatan lokal dengan akurat', () => {
      expect(classifyMapelKelompok('PRODUKTIF', 'Basis Data')).toBe('PRODUKTIF');
      expect(classifyMapelKelompok('C3', 'Administrasi Server')).toBe('PRODUKTIF');
      expect(classifyMapelKelompok('UMUM', 'Konsentrasi Keahlian TKJ')).toBe('PRODUKTIF');
      expect(classifyMapelKelompok('A', 'Matematika')).toBe('UMUM');
      expect(classifyMapelKelompok('MULOK', 'Bahasa Sunda')).toBe('MUATAN_LOKAL');
      expect(classifyMapelKelompok(null, 'Bahasa Sunda')).toBe('MUATAN_LOKAL');
    });
  });

  describe('resolveKbmOperationalFilter', () => {
    it('menangguhkan seluruh jadwal KBM kelas XII saat periode PKL aktif, tanpa mengganggu kelas X/XI', async () => {
      mockPrisma.periodeOperasionalKbm.findMany.mockResolvedValue([
        {
          id: 'rule-pkl-xii',
          nama: 'PKL Kelas XII Gelombang 1',
          tipe: 'PKL',
          kelompok_aktif: null,
          tanggal_mulai: new Date('2026-07-01T00:00:00.000Z'),
          tanggal_selesai: new Date('2026-12-20T00:00:00.000Z'),
          target_semua_kelas: false,
          target_kelas_ids: ['kls-xii'],
        },
      ]);

      const ctx = await resolveKbmOperationalFilter('tenant-1', '2026-11-29');
      expect(ctx.hasActiveRules).toBe(true);

      const resXii = ctx.checkSchedule({ kelas_id: 'kls-xii', mapel_id: 'm-1' });
      const resX = ctx.checkSchedule({ kelas_id: 'kls-x', mapel_id: 'm-1' });

      expect(resXii.suspended).toBe(true);
      expect(resXii.tipe).toBe('PKL');
      expect(resX.suspended).toBe(false);
    });

    it('KBM_BLOK PRODUKTIF hanya mengaktifkan mapel produktif dan menangguhkan mapel umum', async () => {
      mockPrisma.periodeOperasionalKbm.findMany.mockResolvedValue([
        {
          id: 'rule-blok-prod',
          nama: 'Blok Produktif 3 Bulan',
          tipe: 'KBM_BLOK',
          kelompok_aktif: 'PRODUKTIF',
          tanggal_mulai: new Date('2026-09-01T00:00:00.000Z'),
          tanggal_selesai: new Date('2026-11-30T00:00:00.000Z'),
          target_semua_kelas: false,
          target_kelas_ids: ['kls-xi'],
        },
      ]);
      mockPrisma.mapel.findMany.mockResolvedValue([
        { id: 'm-prod', nama_mapel: 'Pemrograman Web', kelompok_mapel: 'PRODUKTIF' },
        { id: 'm-umum', nama_mapel: 'Bahasa Indonesia', kelompok_mapel: 'UMUM' },
      ]);

      const ctx = await resolveKbmOperationalFilter('tenant-1', '2026-11-29');
      const prodCheck = ctx.checkSchedule({ kelas_id: 'kls-xi', mapel_id: 'm-prod' });
      const umumCheck = ctx.checkSchedule({ kelas_id: 'kls-xi', mapel_id: 'm-umum' });

      expect(prodCheck.suspended).toBe(false);
      expect(umumCheck.suspended).toBe(true);
      expect(umumCheck.tipe).toBe('KBM_BLOK');
    });

    it('Auto-Sync Event CBT men-skip target_tingkat + non_kbm_extra_tingkat tepat di tanggal ujian dan otomatis berakhir setelahnya', async () => {
      mockPrisma.cbtEvent.findMany.mockResolvedValue([
        {
          id: 'cbt-asts',
          nama_event: 'ASTS Ganjil',
          is_active: true,
          tipe_pelaksanaan: 'MASSAL',
          suspend_kbm_during_exam: true,
          target_tingkat: [10, 11],
          non_kbm_extra_tingkat: [12],
          days_config: [
            { tanggal: '2026-12-01' },
            { tanggal: '2026-12-02' },
          ],
        },
      ]);

      // Hari ujian aktif: X, XI (peserta) + XII (extra non-KBM) semua ditangguhkan
      const duringExam = await resolveKbmOperationalFilter('tenant-1', '2026-12-01');
      expect(duringExam.hasActiveRules).toBe(true);
      expect(duringExam.checkSchedule({ kelas_id: 'kls-x' }).suspended).toBe(true);
      expect(duringExam.checkSchedule({ kelas_id: 'kls-xi' }).suspended).toBe(true);
      expect(duringExam.checkSchedule({ kelas_id: 'kls-xii' }).suspended).toBe(true);

      // Sehari setelah ujian berakhir: otomatis kedaluwarsa, KBM kembali normal
      const afterExam = await resolveKbmOperationalFilter('tenant-1', '2026-12-03');
      expect(afterExam.hasActiveRules).toBe(false);
      expect(afterExam.checkSchedule({ kelas_id: 'kls-x' }).suspended).toBe(false);
      expect(afterExam.checkSchedule({ kelas_id: 'kls-xii' }).suspended).toBe(false);
    });

    it('Event CBT tipe MANDIRI atau suspend_kbm_during_exam=false tidak menangguhkan KBM', async () => {
      mockPrisma.cbtEvent.findMany.mockResolvedValue([
        {
          id: 'cbt-mandiri',
          nama_event: 'Tryout Mandiri',
          is_active: true,
          tipe_pelaksanaan: 'MANDIRI',
          suspend_kbm_during_exam: true,
          target_tingkat: [12],
          days_config: [{ tanggal: '2026-12-01' }],
        },
        {
          id: 'cbt-nosuspend',
          nama_event: 'Ujian Tanpa Suspend KBM',
          is_active: true,
          tipe_pelaksanaan: 'MASSAL',
          suspend_kbm_during_exam: false,
          target_tingkat: [10],
          days_config: [{ tanggal: '2026-12-01' }],
        },
      ]);

      const ctx = await resolveKbmOperationalFilter('tenant-1', '2026-12-01');
      expect(ctx.hasActiveRules).toBe(false);
      expect(ctx.checkSchedule({ kelas_id: 'kls-x' }).suspended).toBe(false);
      expect(ctx.checkSchedule({ kelas_id: 'kls-xii' }).suspended).toBe(false);
    });
  });
});
