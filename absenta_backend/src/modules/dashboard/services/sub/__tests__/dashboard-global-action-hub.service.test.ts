jest.mock('@/utils/prisma', () => ({
  prisma: {
    user: { findMany: jest.fn() },
    perangkatAjar: { count: jest.fn().mockResolvedValue(0) },
    permohonanIzinGuru: { count: jest.fn().mockResolvedValue(0) },
    permohonanIzinSiswa: { count: jest.fn().mockResolvedValue(0) },
    kelas: { findMany: jest.fn().mockResolvedValue([]) },
    organizationalAssignment: { findMany: jest.fn().mockResolvedValue([]) },
    suratMasuk: { count: jest.fn().mockResolvedValue(0) },
    sarprasLoan: { count: jest.fn().mockResolvedValue(0) },
    sarprasAssetRepair: { count: jest.fn().mockResolvedValue(0) },
    saranMasuk: { count: jest.fn().mockResolvedValue(0) },
  },
}));

jest.mock('@/infra/redis/redisClient', () => ({
  getRedisConnection: jest.fn(() => null),
}));

jest.mock('@/utils/app-logger', () => ({
  appLogger: {
    warn: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock('../dashboard-action-hub.service', () => ({
  dashboardActionHubService: {
    getMyActionHub: jest.fn(),
  },
}));

import { prisma } from '@/utils/prisma';
import { dashboardActionHubService } from '../dashboard-action-hub.service';
import {
  DashboardGlobalActionHubService,
  clearGlobalActionHubCache,
} from '../dashboard-global-action-hub.service';

describe('DashboardGlobalActionHubService (True SSOT Control Tower)', () => {
  const service = new DashboardGlobalActionHubService();

  beforeEach(() => {
    jest.clearAllMocks();
    clearGlobalActionHubCache();
  });

  it('deduplicates shared unit tasks across multiple PICs and preserves Guru photo & WA phone', async () => {
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'u-1',
        full_name: 'Slamet Pramono',
        no_hp: null,
        Guru: { id: 'g-1', nama_guru: 'SLAMET PRAMONO, S.T.', no_hp: '081234567890', foto: '/uploads/slamet.jpg' },
      },
      {
        id: 'u-2',
        full_name: 'Tim Kurikulum 1',
        no_hp: '081299998888',
        Guru: { id: 'g-2', nama_guru: 'TIM KURIKULUM 1', no_hp: '081299998888', foto: '/uploads/kur1.jpg' },
      },
      {
        id: 'u-3',
        full_name: 'Tim Kurikulum 2',
        no_hp: '081277776666',
        Guru: { id: 'g-3', nama_guru: 'TIM KURIKULUM 2', no_hp: '081277776666', foto: null },
      },
    ]);

    (dashboardActionHubService.getMyActionHub as jest.Mock).mockImplementation(async (_t: string, userId: string) => {
      if (userId === 'u-1') {
        return {
          summary: { total: 1, critical: 1, today: 0, upcoming: 0 },
          actions: [
            {
              id: 'kaprog_pkl_tsm',
              division: 'HUBIN',
              urgency: 'CRITICAL',
              title: 'Monitoring Nilai PKL — TSM',
              subtitle: '2 siswa belum dinilai',
              badgeText: '2 Belum Lengkap',
              progress: { current: 64, total: 66, percent: 97, label: '64/66 Lengkap', variant: 'rose' },
              action: { label: 'Buka Kaprog', type: 'NAVIGATE', target: '/dashboard?tab=kaprog' },
              sourceModule: { table: 'SiswaPkl', entityId: 'jur-tsm' },
              roleGroup: { key: 'KAPROG', label: 'Sebagai Kajur', order: 2 },
            },
          ],
        };
      }
      // Shared task with identical id for u-2 and u-3
      return {
        summary: { total: 1, critical: 0, today: 1, upcoming: 0 },
        actions: [
          {
            id: 'kurikulum_shared_anomaly',
            division: 'KURIKULUM',
            urgency: 'TODAY',
            title: 'Anomali KBM Hari Ini',
            subtitle: '3 sesi perlu diperiksa',
            badgeText: '3 Sesi',
            action: { label: 'Periksa', type: 'NAVIGATE', target: '/dashboard?tab=kurikulum' },
            sourceModule: { table: 'SesiAbsensi', entityId: 'today' },
            roleGroup: { key: 'KURIKULUM', label: 'Sebagai Kurikulum', order: 4 },
          },
        ],
      };
    });

    const result = await service.getGlobalActionHub('tenant-1', true, true);

    expect(result.summary.scannedUsersCount).toBe(3);
    expect(result.summary.totalTasks).toBe(2);
    expect(result.summary.criticalCount).toBe(1);
    expect(result.summary.warningCount).toBe(1);

    const kaprogTask = result.tasks.find((t) => t.roleKey === 'KAPROG');
    expect(kaprogTask?.pic?.name).toBe('SLAMET PRAMONO, S.T.');
    expect(kaprogTask?.pic?.phone).toBe('6281234567890');
    expect(kaprogTask?.pic?.foto).toBe('/uploads/slamet.jpg');
    expect(kaprogTask?.pic?.extraCount).toBe(0);

    const kurTask = result.tasks.find((t) => t.roleKey === 'KURIKULUM');
    expect(kurTask?.pic?.name).toBe('TIM KURIKULUM 1');
    expect(kurTask?.pic?.extraCount).toBe(1);
  });

  it('automatically captures new future roleGroups from getMyActionHub without code changes', async () => {
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      { id: 'u-bos', full_name: 'Bendahara BOS', no_hp: '08111111111', Guru: null },
    ]);

    (dashboardActionHubService.getMyActionHub as jest.Mock).mockResolvedValue({
      summary: { total: 1, critical: 1, today: 0, upcoming: 0 },
      actions: [
        {
          id: 'bos_spj_pending',
          division: 'TU',
          urgency: 'CRITICAL',
          title: 'SPJ BOS Triwulan 2 Belum Unggah',
          subtitle: 'Batas waktu 2 hari lagi',
          badgeText: '1 SPJ',
          action: { label: 'Buka BOS', type: 'NAVIGATE', target: '/dashboard?tab=bos' },
          sourceModule: { table: 'BosSpj', entityId: 'spj-1' },
          roleGroup: { key: 'BENDAHARA_BOS', label: 'Sebagai Bendahara BOS', order: 12 },
        },
      ],
    });

    const result = await service.getGlobalActionHub('tenant-2', true, true);
    const bosDiv = result.divisions.find((d) => d.roleKey === 'BENDAHARA_BOS');
    expect(bosDiv).toBeDefined();
    expect(bosDiv?.roleLabel).toBe('Bendahara BOS');
    expect(bosDiv?.totalTasks).toBe(1);
    expect(bosDiv?.criticalCount).toBe(1);
  });
});
