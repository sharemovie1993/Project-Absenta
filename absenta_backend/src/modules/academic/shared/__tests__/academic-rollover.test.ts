import {
  rolloverKurikulumAndPlotting,
  rolloverOrganizationalAssignments,
} from '../academic-rollover.helper';
import { NilaiCrudService } from '@/modules/rapor/services/sub/nilai-crud.service';
import { prisma } from '@/utils/prisma';

jest.mock('@/utils/timezone.utils', () => ({
  getTodayWibString: () => '2026-12-13',
  getWibNow: () => new Date('2026-12-13T00:00:00Z'),
}));

jest.mock('@/utils/prisma', () => ({
  prisma: {
    guru: { findFirst: jest.fn() },
    kelas: { findUnique: jest.fn() },
    jurusan: { findFirst: jest.fn() },
    unitPengajaran: { findMany: jest.fn() },
    jadwalKBM: { findMany: jest.fn() },
  },
}));

function createMockTx(overrides: Partial<Record<string, any>> = {}) {
  const mkList = () => jest.fn().mockResolvedValue([]);
  const mkCreateMany = () => jest.fn().mockResolvedValue({ count: 0 });
  const mkFindFirst = () => jest.fn().mockResolvedValue(null);

  return {
    strukturKurikulum: { findMany: mkList(), createMany: mkCreateMany() },
    guruMapel: {
      findMany: mkList(),
      create: jest.fn(),
    },
    unitPengajaran: { create: jest.fn() },
    guruTimeOff: { findMany: mkList(), createMany: mkCreateMany() },
    raporSetting: { findFirst: mkFindFirst(), create: jest.fn() },
    jadwalPiketGuru: { findMany: mkList(), createMany: mkCreateMany() },
    jadwalKegiatan: { findMany: mkList(), createMany: mkCreateMany() },
    mapelPeriodeAlias: { findMany: mkList(), createMany: mkCreateMany() },
    ketarunaanSkemaConfig: { findMany: mkList(), createMany: mkCreateMany() },
    ekologiConfig: { findFirst: mkFindFirst(), create: jest.fn() },
    bkPlotingKelas: { findMany: mkList(), createMany: mkCreateMany() },
    bkSnbpConfig: { findFirst: mkFindFirst(), create: jest.fn() },
    hubinSetting: { findFirst: mkFindFirst(), create: jest.fn() },
    settingDeskripsiPkl: { findMany: mkList(), createMany: mkCreateMany() },
    kospConfig: { findFirst: mkFindFirst(), create: jest.fn() },
    organizationalPosition: { findFirst: mkFindFirst() },
    organizationalAssignment: {
      findMany: mkList(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn(),
    },
    ...overrides,
  } as any;
}

describe('Academic Rollover SSOT & Team Teaching Context', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rolloverKurikulumAndPlotting', () => {
    it('menyalurkan GuruMapel + UnitPengajaran, memetakan unitIdMap, dan mengosongkan tanggal RaporSetting pada transisi semester (IN_YEAR)', async () => {
      const tx = createMockTx({
        guruMapel: {
          findMany: jest
            .fn()
            .mockResolvedValueOnce([
              {
                id: 'gm-old-1',
                guru_id: 'guru-1',
                mapel_id: 'mapel-1',
                kelas_id: 'kelas-1',
                jurusan_id: 'jur-1',
                teaching_mode: 'SINGLE',
                UnitPengajaran: [
                  {
                    id: 'unit-old-1',
                    mapel_id: 'mapel-1',
                    kelas_id: 'kelas-1',
                    jurusan_id: 'jur-1',
                    nama_unit: null,
                    guru_id: 'guru-1',
                    jp_alokasi: 4,
                    target_sumatif_slot: null,
                    urutan: 1,
                    is_active: true,
                  },
                ],
              },
            ])
            .mockResolvedValueOnce([]),
          create: jest.fn().mockResolvedValue({ id: 'gm-new-1', UnitPengajaran: [] }),
        },
        unitPengajaran: {
          create: jest.fn().mockResolvedValue({ id: 'unit-new-1', guru_id: 'guru-1', urutan: 1, nama_unit: null }),
        },
        raporSetting: {
          findFirst: jest
            .fn()
            .mockResolvedValueOnce({
              tempat_terbit: 'Purwakarta',
              tanggal_rapor: '2026-12-20',
              tanggal_pleno: '2026-12-18',
              kepsek_status: 'DEFINITIF',
              kepsek_nama: 'Kepala Sekolah',
              kepsek_nip: '19800101',
              ukuran_kertas: 'A4',
              tampilkan_kop: true,
              tampilkan_qr: true,
              tampilkan_kokurikuler: false,
              kokurikuler_per_tingkat: null,
              mode_cetak_rapor: 'SUMATIF_AND_CP',
              sumber_nilai_rapor: 'FORMULA_SUMATIF',
              require_module_lock_for_print: true,
            })
            .mockResolvedValueOnce(null),
          create: jest.fn().mockResolvedValue({ id: 'rs-new-1' }),
        },
      });

      const res = await rolloverKurikulumAndPlotting(tx, {
        tenantId: 'tenant-1',
        sourceTpId: 'tp-1',
        sourceSemId: 'sem-ganjil',
        targetTpId: 'tp-1',
        targetSemId: 'sem-genap',
        includeTapelLevelStruktur: false,
      });

      expect(res.clonedGuruMapelCount).toBe(1);
      expect(res.clonedUnitCount).toBe(1);
      expect(res.unitIdMap.get('unit-old-1')).toBe('unit-new-1');

      // RaporSetting disalin tapi tanggal cetak dikosongkan
      expect(tx.raporSetting.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            semester_id: 'sem-genap',
            tempat_terbit: 'Purwakarta',
            tanggal_rapor: null,
            tanggal_pleno: null,
          }),
        })
      );

      // Config level Tapel tidak dijalankan pada IN_YEAR
      expect(tx.bkPlotingKelas.findMany).not.toHaveBeenCalled();
      expect(tx.hubinSetting.findFirst).not.toHaveBeenCalled();
    });

    it('menyalin config level Tapel (StrukturKurikulum, BkPlotingKelas, BkSnbpConfig, HubinSetting, KospConfig) saat CROSS_YEAR', async () => {
      const tx = createMockTx({
        strukturKurikulum: {
          findMany: jest
            .fn()
            .mockResolvedValueOnce([
              {
                mapel_id: 'mapel-1',
                tingkat: 10,
                jurusan_id: 'jur-1',
                semester_id: null,
                jp_per_minggu: 4,
                kelompok: 'Kejuruan',
                urutan: 1,
                is_active: true,
              },
            ])
            .mockResolvedValueOnce([]),
          createMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        bkPlotingKelas: {
          findMany: jest
            .fn()
            .mockResolvedValueOnce([{ guru_id: 'bk-1', kelas_id: 'k-10', catatan: null, created_by: 'u-1' }])
            .mockResolvedValueOnce([]),
          createMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        bkSnbpConfig: {
          findFirst: jest
            .fn()
            .mockResolvedValueOnce({
              jenjang_mode: 'SNBP_PTN',
              akreditasi: 'A',
              kuota_persen: 40,
              bonus_erapor_persen: 0,
              rentang_semester: 5,
              include_pkl: true,
              avg_method: 'PER_MAPEL_TOTAL',
              cadangan_buffer: 10,
              exclude_kasus_berat: false,
              is_locked: true,
            })
            .mockResolvedValueOnce(null),
          create: jest.fn().mockResolvedValue({ id: 'snbp-new' }),
        },
        hubinSetting: {
          findFirst: jest
            .fn()
            .mockResolvedValueOnce({
              assessment_mode: 'DUDI_ONLY',
              weight_dudi: 70,
              weight_laporan: 15,
              weight_sidang: 15,
              durasi_jp: '640 JP',
              tempat_terbit: 'Purwakarta',
              penandatangan_nama: 'Kepsek',
              penandatangan_nip: '123',
              visit_cycle_target: 3,
            })
            .mockResolvedValueOnce(null),
          create: jest.fn().mockResolvedValue({ id: 'hubin-new' }),
        },
      });

      const res = await rolloverKurikulumAndPlotting(tx, {
        tenantId: 'tenant-1',
        sourceTpId: 'tp-old',
        sourceSemId: 'sem-genap-old',
        targetTpId: 'tp-new',
        targetSemId: 'sem-ganjil-new',
        includeTapelLevelStruktur: true,
      });

      expect(res.clonedStrukturCount).toBe(1);
      expect(tx.bkPlotingKelas.createMany).toHaveBeenCalledTimes(1);
      expect(tx.bkSnbpConfig.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tahun_pelajaran_id: 'tp-new', is_locked: false }),
        })
      );
      expect(tx.hubinSetting.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tahun_pelajaran_id: 'tp-new',
            nomor_surat_sertifikat: null,
            tanggal_terbit: null,
          }),
        })
      );
    });
  });

  describe('rolloverOrganizationalAssignments', () => {
    it('mempertahankan posisi non-WALIKELAS dan memindahkan WALIKELAS sesuai kelas tujuan pada mode FOLLOW_CLASS (skip LULUS)', async () => {
      const tx = createMockTx({
        organizationalPosition: { findFirst: jest.fn().mockResolvedValue({ id: 'pos-wali' }) },
        organizationalAssignment: {
          findMany: jest
            .fn()
            .mockResolvedValueOnce([
              { id: 'a1', position_id: 'pos-wali', user_id: 'u-wali-10', kelas_id: 'k-10', unit_id: null, is_leader: false, assignment_flag: null, custom_title: null },
              { id: 'a2', position_id: 'pos-wali', user_id: 'u-wali-12', kelas_id: 'k-12', unit_id: null, is_leader: false, assignment_flag: null, custom_title: null },
              { id: 'a3', position_id: 'pos-waka', user_id: 'u-waka', kelas_id: null, unit_id: null, is_leader: true, assignment_flag: null, custom_title: null },
            ])
            .mockResolvedValueOnce([]),
          updateMany: jest.fn().mockResolvedValue({ count: 3 }),
          create: jest.fn().mockResolvedValue({ id: 'new-assign' }),
        },
      });

      const created = await rolloverOrganizationalAssignments(tx, {
        tenantId: 'tenant-1',
        sourceTpId: 'tp-old',
        targetTpId: 'tp-new',
        waliKelasMode: 'FOLLOW_CLASS',
        includeOtherPositions: true,
        classMapping: [
          { fromKelasId: 'k-10', toKelasId: 'k-11' },
          { fromKelasId: 'k-12', toKelasId: 'LULUS' },
        ],
      });

      expect(created).toBe(2); // u-wali-10 -> k-11, u-waka -> tetap; u-wali-12 (LULUS) dilewati
      expect(tx.organizationalAssignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ position_id: 'pos-wali', user_id: 'u-wali-10', kelas_id: 'k-11', tahun_pelajaran_id: 'tp-new' }),
        })
      );
      expect(tx.organizationalAssignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ position_id: 'pos-waka', user_id: 'u-waka', tahun_pelajaran_id: 'tp-new' }),
        })
      );
    });
  });

  describe('NilaiCrudService.getTeamTeachingContext', () => {
    it('tidak menganggap 2 guru SINGLE berbeda di scope Jurusan sebagai Team Teaching (slot tetap 4)', async () => {
      (prisma.guru.findFirst as jest.Mock).mockResolvedValue({ id: 'guru-har' });
      (prisma.kelas.findUnique as jest.Mock).mockResolvedValue({
        id: 'kelas-xte1',
        nama_kelas: 'X TE 1',
        tingkat: 10,
        jurusan_id: 'jur-toi',
        Jurusan: { id: 'jur-toi', nama: 'Teknik Otomasi Industri', kode: 'TOI', singkatan: 'TOI', ProgramKeahlian: null },
      });
      (prisma.unitPengajaran.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'u-har',
          guru_mapel_id: 'gm-har',
          guru_id: 'guru-har',
          kelas_id: null,
          jurusan_id: 'jur-toi',
          nama_unit: null,
          urutan: 1,
          target_sumatif_slot: null,
          Guru: { id: 'guru-har', nama_guru: 'HARDHONO', foto: null },
          GuruMapel: { guru_id: 'guru-har', teaching_mode: 'SINGLE' },
        },
        {
          id: 'u-aceng',
          guru_mapel_id: 'gm-aceng',
          guru_id: 'guru-aceng',
          kelas_id: null,
          jurusan_id: 'jur-toi',
          nama_unit: null,
          urutan: 1,
          target_sumatif_slot: null,
          Guru: { id: 'guru-aceng', nama_guru: 'ACENG', foto: null },
          GuruMapel: { guru_id: 'guru-aceng', teaching_mode: 'SINGLE' },
        },
      ]);
      (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValue([
        { unit_pengajaran_id: 'u-har', guru_id: 'guru-har', guru_pelaksana_id: null },
      ]);

      const ctx = await NilaiCrudService.getTeamTeachingContext(
        'tenant-1',
        {
          kelas_id: 'kelas-xte1',
          mapel_id: 'mapel-ddpk',
          tahun_pelajaran_id: 'tp-1',
          semester_id: 'sem-1',
        },
        { id: 'user-har', roleName: 'GURU' }
      );

      expect(ctx.is_team_teaching).toBe(false);
      expect(ctx.active_slots).toEqual(['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4']);
      expect(ctx.units).toHaveLength(1);
      expect(ctx.units[0].guru_id).toBe('guru-har');
    });
  });
});
