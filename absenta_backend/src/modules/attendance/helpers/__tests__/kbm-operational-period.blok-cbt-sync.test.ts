jest.mock('@/utils/prisma', () => ({
  prisma: {
    periodeOperasionalKbm: { findMany: jest.fn() },
    cbtEvent: { findMany: jest.fn() },
    tahunPelajaran: { findFirst: jest.fn() },
    mapel: { findMany: jest.fn() },
    strukturKurikulum: { findMany: jest.fn() },
    kelas: { findMany: jest.fn() },
  },
}));

import { prisma } from '@/utils/prisma';
import { resolveKbmOperationalFilter } from '../kbm-operational-period.helper';

describe('resolveKbmOperationalFilter — KBM Blok, Active Tahun Pelajaran, & CBT Auto-Sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('filters StrukturKurikulum by active tahun_pelajaran_id and enforces KBM_BLOK turns', async () => {
    (prisma.periodeOperasionalKbm.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rule-blok-1',
        nama: 'Blok Minggu Ganjil',
        tipe: 'KBM_BLOK',
        kelompok_aktif: 'PRODUKTIF',
        tanggal_mulai: new Date('2026-11-30T00:00:00.000Z'),
        tanggal_selesai: new Date('2026-12-04T00:00:00.000Z'),
        target_semua_kelas: true,
        target_kelas_ids: [],
      },
    ]);
    (prisma.cbtEvent.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValue({ id: 'tp-aktif-2026' });
    (prisma.mapel.findMany as jest.Mock).mockResolvedValue([
      { id: 'mapel-mtk', nama_mapel: 'Matematika', kelompok_mapel: 'UMUM' },
      { id: 'mapel-rpl', nama_mapel: 'Pemrograman Web', kelompok_mapel: 'KEJURUAN' },
    ]);
    (prisma.strukturKurikulum.findMany as jest.Mock).mockResolvedValue([
      { mapel_id: 'mapel-mtk', tingkat: 11, kelompok: 'A' },
      { mapel_id: 'mapel-rpl', tingkat: 11, kelompok: 'C3' },
    ]);
    (prisma.kelas.findMany as jest.Mock).mockResolvedValue([{ id: 'k-11-rpl', tingkat: 11 }]);

    const ctx = await resolveKbmOperationalFilter('tenant-1', '2026-11-30');

    expect(prisma.strukturKurikulum.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenant_id: 'tenant-1',
          is_active: true,
          tahun_pelajaran_id: 'tp-aktif-2026',
        }),
      })
    );
    expect(ctx.hasActiveRules).toBe(true);
    expect(ctx.checkSchedule({ kelas_id: 'k-11-rpl', mapel_id: 'mapel-mtk' }).suspended).toBe(true);
    expect(ctx.checkSchedule({ kelas_id: 'k-11-rpl', mapel_id: 'mapel-rpl' }).suspended).toBe(false);
  });

  it('auto-syncs CBT Event days_config as NON_KBM only on exact exam dates and target/extra tingkat', async () => {
    (prisma.periodeOperasionalKbm.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.cbtEvent.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'evt-asas',
        nama_event: 'ASAS Ganjil',
        kode_event: 'ASAS',
        tipe_pelaksanaan: 'MASSAL',
        suspend_kbm_during_exam: true,
        target_tingkat: [10, 11],
        non_kbm_extra_tingkat: [12],
        days_config: [{ tanggal: '2026-11-30' }, { tanggal: '2026-12-01' }],
      },
    ]);
    (prisma.kelas.findMany as jest.Mock).mockResolvedValue([
      { id: 'k-10', tingkat: 10 },
      { id: 'k-12', tingkat: 12 },
    ]);

    const onExamDay = await resolveKbmOperationalFilter('tenant-1', '2026-11-30');
    expect(onExamDay.hasActiveRules).toBe(true);
    expect(onExamDay.checkSchedule({ kelas_id: 'k-10', mapel_id: 'm1' })).toMatchObject({
      suspended: true,
      tipe: 'NON_KBM',
    });
    expect(onExamDay.checkSchedule({ kelas_id: 'k-12', mapel_id: 'm1' })).toMatchObject({
      suspended: true,
      tipe: 'NON_KBM',
    });

    const offExamDay = await resolveKbmOperationalFilter('tenant-1', '2026-12-05');
    expect(offExamDay.hasActiveRules).toBe(false);
    expect(offExamDay.checkSchedule({ kelas_id: 'k-10', mapel_id: 'm1' }).suspended).toBe(false);
  });
});
