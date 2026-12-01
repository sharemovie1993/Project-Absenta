jest.mock('@/utils/prisma', () => ({
  prisma: {
    sekolah: { findFirst: jest.fn() },
    kelas: { findFirst: jest.fn(), findMany: jest.fn() },
  },
}));

import { prisma } from '@/utils/prisma';
import {
  getJenjangEntryMeta,
  getKelasAwalCandidatesForKelas,
  resolveSiswaKelasAwal,
} from '../kelas-awal.helper';

const mockPrisma = prisma as any;

describe('kelas-awal.helper (Multi-Jenjang & Relasional ProgramKeahlian)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('mengenali tingkat awal masuk untuk SD, SMP, SMA, dan SMK', () => {
    expect(getJenjangEntryMeta('SD')).toEqual({ jenjang: 'SD', tingkatMin: 1, romanLabel: 'I', isSmk: false });
    expect(getJenjangEntryMeta('SMP')).toEqual({ jenjang: 'SMP', tingkatMin: 7, romanLabel: 'VII', isSmk: false });
    expect(getJenjangEntryMeta('MTs')).toEqual({ jenjang: 'MTS', tingkatMin: 7, romanLabel: 'VII', isSmk: false });
    expect(getJenjangEntryMeta('SMA')).toEqual({ jenjang: 'SMA', tingkatMin: 10, romanLabel: 'X', isSmk: false });
    expect(getJenjangEntryMeta('SMK')).toEqual({ jenjang: 'SMK', tingkatMin: 10, romanLabel: 'X', isSmk: true });
  });

  it('SMK: XII TAV 1 menelusuri graf ProgramKeahlian TE -> kandidat [X TE 1, X TE 2, X TE 3] tanpa string parsing dan fallback aman ke X', async () => {
    mockPrisma.sekolah.findFirst.mockResolvedValue({ jenjang: 'SMK' });
    mockPrisma.kelas.findFirst.mockResolvedValue({
      id: 'kls-xii-tav-1',
      nama_kelas: 'XII TAV 1',
      tingkat: 12,
      jurusan_id: 'jur-tav',
      Jurusan: {
        id: 'jur-tav',
        nama: 'Teknik Audio Video',
        program_keahlian_id: 'pk-te',
        ProgramKeahlian: { id: 'pk-te', nama: 'Teknik Elektronika', kode: 'TE' },
      },
    });
    mockPrisma.kelas.findMany.mockResolvedValue([
      { id: 'k-x-te-1', nama_kelas: 'X TE 1', tingkat: 10, jurusan_id: 'jur-te', Jurusan: { id: 'jur-te', nama: 'TE', program_keahlian_id: 'pk-te', ProgramKeahlian: { id: 'pk-te', nama: 'Teknik Elektronika', kode: 'TE' } } },
      { id: 'k-x-te-2', nama_kelas: 'X TE 2', tingkat: 10, jurusan_id: 'jur-te', Jurusan: { id: 'jur-te', nama: 'TE', program_keahlian_id: 'pk-te', ProgramKeahlian: { id: 'pk-te', nama: 'Teknik Elektronika', kode: 'TE' } } },
      { id: 'k-x-te-3', nama_kelas: 'X TE 3', tingkat: 10, jurusan_id: 'jur-te', Jurusan: { id: 'jur-te', nama: 'TE', program_keahlian_id: 'pk-te', ProgramKeahlian: { id: 'pk-te', nama: 'Teknik Elektronika', kode: 'TE' } } },
      { id: 'k-x-tm-1', nama_kelas: 'X TM 1', tingkat: 10, jurusan_id: 'jur-tm', Jurusan: { id: 'jur-tm', nama: 'TM', program_keahlian_id: 'pk-tm', ProgramKeahlian: { id: 'pk-tm', nama: 'Teknik Mesin', kode: 'TM' } } },
    ]);

    const cand = await getKelasAwalCandidatesForKelas('t-1', 'kls-xii-tav-1');
    expect(cand.candidates.map((c) => c.nama_kelas)).toEqual(['X TE 1', 'X TE 2', 'X TE 3']);

    const resolved = await resolveSiswaKelasAwal({
      tenantId: 't-1',
      kelasAwalId: null,
      earliestKelas: { id: 'kls-xii-tav-1', nama_kelas: 'XII TAV 1', tingkat: 12 },
      currentKelas: { id: 'kls-xii-tav-1', nama_kelas: 'XII TAV 1', tingkat: 12 },
    });
    expect(resolved.kelas_awal).toBe('X');
    expect(resolved.source).toBe('FALLBACK_TINGKAT_MIN');
    expect(resolved.needs_selection).toBe(true);
  });

  it('Explicit kelas_awal_id (misal X TE 3) selalu menjadi prioritas #1', async () => {
    mockPrisma.kelas.findFirst.mockResolvedValue({ id: 'k-x-te-3', nama_kelas: 'X TE 3' });

    const resolved = await resolveSiswaKelasAwal({
      tenantId: 't-1',
      kelasAwalId: 'k-x-te-3',
      earliestKelas: { id: 'kls-xii-tav-1', nama_kelas: 'XII TAV 1', tingkat: 12 },
    });
    expect(resolved).toEqual({
      kelas_awal_id: 'k-x-te-3',
      kelas_awal: 'X TE 3',
      source: 'EXPLICIT',
      needs_selection: false,
    });
  });

  it('SMP: siswa IX A tanpa kelas_awal_id & banyak kelas VII fallback aman ke VII (bukan X atau IX A)', async () => {
    mockPrisma.sekolah.findFirst.mockResolvedValue({ jenjang: 'SMP' });
    mockPrisma.kelas.findFirst.mockResolvedValue({
      id: 'k-ix-a',
      nama_kelas: 'IX A',
      tingkat: 9,
      jurusan_id: null,
      Jurusan: null,
    });
    mockPrisma.kelas.findMany.mockResolvedValue([
      { id: 'k-vii-a', nama_kelas: 'VII A', tingkat: 7, jurusan_id: null, Jurusan: null },
      { id: 'k-vii-b', nama_kelas: 'VII B', tingkat: 7, jurusan_id: null, Jurusan: null },
    ]);

    const resolved = await resolveSiswaKelasAwal({
      tenantId: 't-smp',
      kelasAwalId: null,
      earliestKelas: { id: 'k-ix-a', nama_kelas: 'IX A', tingkat: 9 },
      currentKelas: { id: 'k-ix-a', nama_kelas: 'IX A', tingkat: 9 },
    });
    expect(resolved.kelas_awal).toBe('VII');
    expect(resolved.needs_selection).toBe(true);
  });
});
