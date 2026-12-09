jest.mock('@/utils/prisma', () => ({
  prisma: {
    tenant: { findFirst: jest.fn() },
    sekolah: { findFirst: jest.fn() },
    tahunPelajaran: { findFirst: jest.fn(), findMany: jest.fn() },
    bkSnbpConfig: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    bkSnbpCandidate: { findMany: jest.fn(), findFirst: jest.fn(), createMany: jest.fn(), upsert: jest.fn(), update: jest.fn() },
    siswa: { findMany: jest.fn() },
    nilaiSiswa: { findMany: jest.fn() },
    siswaPkl: { findMany: jest.fn() },
    bkAsesmenAttempt: { findMany: jest.fn() },
    kasusBK: { findMany: jest.fn() },
    $transaction: jest.fn(async (ops: any[]) => ops),
  },
}));

import { prisma } from '@/utils/prisma';
import {
  resolveEligibilityPolicy,
  resolveKuotaFromAkreditasi,
  BpbkSnbpService,
} from '../bpbk-snbp.service';

describe('BpbkSnbpService — Multi-Jenjang Policy, PKL Sem 5 & Auto-Promosi Cadangan', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mengadaptasi policy multi-jenjang dengan presisi (SD tersembunyi, SMP SPMB, SMK 3/4 tahun)', () => {
    const sdPolicy = resolveEligibilityPolicy({ durasi_smk: '3_TAHUN' }, { jenjang: 'SD', akreditasi: 'A' });
    expect(sdPolicy.isVisible).toBe(false);
    expect(sdPolicy.mode).toBe('HIDDEN');

    const smpPolicy = resolveEligibilityPolicy({ durasi_smk: '3_TAHUN' }, { jenjang: 'SMP', akreditasi: 'A' });
    expect(smpPolicy.isVisible).toBe(true);
    expect(smpPolicy.mode).toBe('SPMB_LANJUTAN');
    expect(smpPolicy.targetTingkatNum).toBe(9);
    expect(smpPolicy.supportsQuota).toBe(false);

    const smk3Policy = resolveEligibilityPolicy({ durasi_smk: '3_TAHUN' }, { jenjang: 'SMK', akreditasi: 'A' });
    expect(smk3Policy.mode).toBe('SNBP_PTN');
    expect(smk3Policy.targetTingkatNum).toBe(12);
    expect(smk3Policy.defaultRentangSemester).toBe(5);
    expect(smk3Policy.supportsPkl).toBe(true);
    expect(smk3Policy.defaultKuotaPersen).toBe(40);

    const smk4Policy = resolveEligibilityPolicy({ durasi_smk: '4_TAHUN' }, { jenjang: 'SMK', akreditasi: 'B' });
    expect(smk4Policy.targetTingkatNum).toBe(13);
    expect(smk4Policy.defaultRentangSemester).toBe(7);
    expect(smk4Policy.defaultKuotaPersen).toBe(25);
  });

  it('memetakan kuota akreditasi A/B/C sesuai standar SNPMB', () => {
    expect(resolveKuotaFromAkreditasi('A')).toEqual({ normalized: 'A', kuotaPersen: 40 });
    expect(resolveKuotaFromAkreditasi('B')).toEqual({ normalized: 'B', kuotaPersen: 25 });
    expect(resolveKuotaFromAkreditasi('C')).toEqual({ normalized: 'C', kuotaPersen: 5 });
  });

  it('menggabungkan nilai SiswaPkl pada Semester 5 SMK dan melakukan overlay hasil Asesmen Peminatan', async () => {
    (prisma.tenant.findFirst as jest.Mock).mockResolvedValue({ id: 't-1', durasi_smk: '3_TAHUN' });
    (prisma.sekolah.findFirst as jest.Mock).mockResolvedValue({ jenjang: 'SMK', durasi_smk: '3_TAHUN', akreditasi: 'A' });
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValue({ id: 'tp-5', tahun: '2026/2027' });
    (prisma.bkSnbpConfig.findFirst as jest.Mock).mockResolvedValue({
      id: 'cfg-1',
      tenant_id: 't-1',
      tahun_pelajaran_id: 'tp-5',
      jenjang_mode: 'SNBP_PTN',
      akreditasi: 'A',
      kuota_persen: 50,
      bonus_erapor_persen: 0,
      rentang_semester: 5,
      include_pkl: true,
      avg_method: 'PER_SEMESTER',
      cadangan_buffer: 5,
      exclude_kasus_berat: false,
      is_locked: false,
    });
    (prisma.siswa.findMany as jest.Mock).mockResolvedValue([
      {
        id: 's-1',
        nis: '1001',
        nisn: '001122',
        nama_siswa: 'Andi',
        kelas_id: 'k-12',
        Kelas: { id: 'k-12', nama_kelas: 'XII RPL 1', tingkat: 'XII', jurusan_id: 'jur-rpl' },
      },
      {
        id: 's-2',
        nis: '1002',
        nisn: '001123',
        nama_siswa: 'Budi',
        kelas_id: 'k-12',
        Kelas: { id: 'k-12', nama_kelas: 'XII RPL 1', tingkat: 'XII', jurusan_id: 'jur-rpl' },
      },
    ]);
    (prisma.tahunPelajaran.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'tp-3',
        tahun: '2024/2025',
        Semester: [
          { id: 'sem-1', nama_semester: 'Ganjil' },
          { id: 'sem-2', nama_semester: 'Genap' },
        ],
      },
      {
        id: 'tp-4',
        tahun: '2025/2026',
        Semester: [
          { id: 'sem-3', nama_semester: 'Ganjil' },
          { id: 'sem-4', nama_semester: 'Genap' },
        ],
      },
      {
        id: 'tp-5',
        tahun: '2026/2027',
        Semester: [{ id: 'sem-5', nama_semester: 'Ganjil' }],
      },
    ]);
    (prisma.nilaiSiswa.findMany as jest.Mock).mockResolvedValue([
      { siswa_id: 's-1', tahun_pelajaran_id: 'tp-3', semester_id: 'sem-1', nilai_rapor_final: 85, Mapel: { nama_mapel: 'Matematika', kode_mapel: 'MTK' } },
      { siswa_id: 's-2', tahun_pelajaran_id: 'tp-3', semester_id: 'sem-1', nilai_rapor_final: 80, Mapel: { nama_mapel: 'Matematika', kode_mapel: 'MTK' } },
    ]);
    (prisma.siswaPkl.findMany as jest.Mock).mockResolvedValue([
      { siswa_id: 's-1', nilai_akhir_pkl: 95, status: 'SELESAI' },
      { siswa_id: 's-2', nilai_akhir_pkl: 90, status: 'SELESAI' },
    ]);
    (prisma.bkAsesmenAttempt.findMany as jest.Mock).mockResolvedValue([
      {
        siswa_id: 's-1',
        skor_detail_json: {
          kode_instrumen: 'PEMINATAN_LANJUTAN',
          dimensions: [
            { kode: 'KULIAH', score: 12 },
            { kode: 'BEKERJA', score: 4 },
          ],
        },
        Sesi: { Instrumen: { kode: 'PEMINATAN_LANJUTAN' } },
      },
    ]);
    (prisma.kasusBK.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.bkSnbpCandidate.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.bkSnbpCandidate.createMany as jest.Mock).mockResolvedValue({ count: 2 });

    const res = await BpbkSnbpService.calculateAndSync('t-1', 'tp-5');

    expect(res.calculated_count).toBe(2);
    const createManyCalls = (prisma.bkSnbpCandidate.createMany as jest.Mock).mock.calls;
    expect(createManyCalls).toHaveLength(1);
    const createdRows: any[] = createManyCalls[0][0].data;
    const andiRow = createdRows.find((r) => r.siswa_id === 's-1');
    expect(andiRow.semester_scores_json.pkl_score).toBe(95);
    expect(andiRow.rata_rata_akhir).toBe(90); // (85 + 95) / 2
    expect(andiRow.minat_asesmen).toBe('KULIAH');
    expect(andiRow.status).toBe('ELIGIBLE');
  });

  it('mempromosikan siswa CADANGAN ke ELIGIBLE secara otomatis ketika siswa ELIGIBLE mengundurkan diri', async () => {
    const mockConfig = {
      id: 'cfg-1',
      kuota_persen: 50,
      bonus_erapor_persen: 0,
      cadangan_buffer: 5,
      jenjang_mode: 'SNBP_PTN',
      exclude_kasus_berat: false,
      is_locked: false,
    };

    (prisma.bkSnbpCandidate.findFirst as jest.Mock).mockResolvedValue({
      id: 'cand-1',
      tenant_id: 't-1',
      config_id: 'cfg-1',
      siswa_id: 's-1',
      jurusan_id: 'jur-rpl',
      status: 'ELIGIBLE',
      Config: mockConfig,
    });
    (prisma.bkSnbpCandidate.update as jest.Mock).mockResolvedValue({ id: 'cand-1', status: 'MENGUNDURKAN_DIRI' });
    (prisma.bkSnbpCandidate.findMany as jest.Mock).mockResolvedValue([
      { id: 'cand-1', siswa_id: 's-1', peringkat_jurusan: 1, rata_rata_akhir: 92, status: 'MENGUNDURKAN_DIRI', promoted_from_cadangan: false, semester_scores_json: {} },
      { id: 'cand-2', siswa_id: 's-2', peringkat_jurusan: 2, rata_rata_akhir: 88, status: 'CADANGAN', promoted_from_cadangan: false, semester_scores_json: {} },
    ]);

    await BpbkSnbpService.updateCandidate('t-1', 'cand-1', 'user-bk', {
      status: 'MENGUNDURKAN_DIRI',
      alasan_mundur: 'Memilih langsung bekerja di industri',
    });

    const updateCalls = (prisma.bkSnbpCandidate.update as jest.Mock).mock.calls;
    expect(updateCalls.some((c) => c[0].where.id === 'cand-2' && c[0].data.status === 'ELIGIBLE' && c[0].data.promoted_from_cadangan === true)).toBe(true);
  });
});
