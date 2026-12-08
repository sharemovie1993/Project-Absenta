import { CbtJadwalService } from '../cbt-jadwal.service';
import { prisma } from '@/utils/prisma';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    cbtJadwalUjian: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    cbtPesertaUjian: {
      deleteMany: jest.fn(),
    },
    cbtBankSoal: {
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    cbtBankSoalKontributor: {
      deleteMany: jest.fn(),
    },
  },
}));

describe('CbtJadwalService.delete — Proteksi Sesi Induk saat Hapus Remedial', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(CbtJadwalService as any, 'invalidateScheduleCaches').mockResolvedValue(undefined);
  });

  it('menghapus sesi remedial HANYA menghapus ID remedial tersebut dan tidak menyentuh sesi induk', async () => {
    (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
      id: 'remedial-1',
      nama_sesi: '[REMEDIAL] DDPK TM (X TM 3)',
      status: 'ACTIVE',
      bank_soal_id: 'bank-1',
      token_ujian: 'TOKENLESS',
      target_kelas_ids: ['kelas-1'],
      setting_keamanan: { is_remedial: true, parent_jadwal_id: 'parent-1' },
      BankSoal: { event_id: 'event-sts' },
      _count: { Peserta: 5 },
    });
    (prisma.cbtPesertaUjian.deleteMany as jest.Mock).mockResolvedValue({ count: 5 });
    (prisma.cbtJadwalUjian.delete as jest.Mock).mockResolvedValue({ id: 'remedial-1' });
    (prisma.cbtBankSoal.findFirst as jest.Mock).mockResolvedValue(null);

    const res = await CbtJadwalService.delete(
      'tenant-1',
      'remedial-1',
      { roleName: 'GURU' },
      { remedialOnly: true }
    );

    expect(res.id).toBe('remedial-1');
    expect(res.is_remedial).toBe(true);
    expect(prisma.cbtPesertaUjian.deleteMany).toHaveBeenCalledWith({
      where: { tenant_id: 'tenant-1', jadwal_ujian_id: 'remedial-1' },
    });
    expect(prisma.cbtJadwalUjian.delete).toHaveBeenCalledTimes(1);
    expect(prisma.cbtJadwalUjian.delete).toHaveBeenCalledWith({
      where: { id: 'remedial-1' },
    });
  });

  it('menolak (403) jika remedialOnly=true tetapi target ID adalah sesi induk (bahkan untuk ADMIN)', async () => {
    (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
      id: 'parent-1',
      nama_sesi: 'DDPK TM (X TM 3)',
      status: 'COMPLETED',
      bank_soal_id: 'bank-1',
      token_ujian: 'ABC123',
      target_kelas_ids: ['kelas-1'],
      setting_keamanan: { event_id: 'event-sts' },
      BankSoal: { event_id: 'event-sts' },
      _count: { Peserta: 35 },
    });

    await expect(
      CbtJadwalService.delete('tenant-1', 'parent-1', { roleName: 'ADMIN' }, { remedialOnly: true })
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(prisma.cbtJadwalUjian.delete).not.toHaveBeenCalled();
    expect(prisma.cbtPesertaUjian.deleteMany).not.toHaveBeenCalled();
  });

  it('menolak (403) guru non-panitia menghapus sesi induk event walau setting_keamanan.event_id kosong', async () => {
    (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
      id: 'parent-2',
      nama_sesi: 'DDPK TM (X TM 1)',
      status: 'COMPLETED',
      bank_soal_id: 'bank-1',
      token_ujian: 'XYZ789',
      target_kelas_ids: ['kelas-1'],
      setting_keamanan: {},
      BankSoal: { event_id: 'event-sts' },
      _count: { Peserta: 30 },
    });

    await expect(
      CbtJadwalService.delete('tenant-1', 'parent-2', { roleName: 'GURU' })
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(prisma.cbtJadwalUjian.delete).not.toHaveBeenCalled();
  });

  it('menolak (409) penghapusan sesi induk jika masih memiliki sesi remedial yang terhubung', async () => {
    (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue({
      id: 'parent-3',
      nama_sesi: 'DDPK TM (X TM 2)',
      status: 'COMPLETED',
      bank_soal_id: 'bank-1',
      token_ujian: 'DEF456',
      target_kelas_ids: ['kelas-1'],
      setting_keamanan: { event_id: 'event-sts' },
      BankSoal: { event_id: 'event-sts' },
      _count: { Peserta: 32 },
    });
    (prisma.cbtJadwalUjian.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'remedial-child-1',
        nama_sesi: '[REMEDIAL] DDPK TM (X TM 2)',
        setting_keamanan: { is_remedial: true, parent_jadwal_id: 'parent-3' },
      },
    ]);

    await expect(
      CbtJadwalService.delete('tenant-1', 'parent-3', { roleName: 'ADMIN' })
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(prisma.cbtJadwalUjian.delete).not.toHaveBeenCalled();
  });
});
