import {
  resolveAnalyticsWindow,
  calculateDelta,
  computeLivePunctuality,
  computeAbsenceMix,
  computeAttendanceRate,
  resolveDailyAndSessionAlpa,
  classifyStudentQuadrant,
  computeMaxAlpaStreak,
  evaluateStudentsHolistic,
  computeStudentRiskScore,
  mergeHolisticSignals,
  flagPartialTrailingBucket,
  classifyTeacherQuadrant,
  evaluateTeachersHolistic,
  buildTeacherImpactMap,
} from '../holistic-analytics.engine';

describe('HolisticAnalyticsEngine — Unit Tests Hasil Dapur Perhitungan', () => {
  describe('1. Scope Window & Delta Antar Periode', () => {
    it('menghasilkan rentang waktu & periode pembanding presisi untuk 1W, 1M, 1S, dan 1Y', () => {
      const ref = new Date('2026-12-01T10:00:00.000Z');

      const w1 = resolveAnalyticsWindow('1W', ref);
      expect(w1.bucketGranularity).toBe('day');
      expect(w1.startDate.toISOString().slice(0, 10)).toBe('2026-11-25');
      expect(w1.endDate.toISOString().slice(0, 10)).toBe('2026-12-01');
      expect(w1.prevEndDate.toISOString().slice(0, 10)).toBe('2026-11-24');
      expect(w1.prevStartDate.toISOString().slice(0, 10)).toBe('2026-11-18');

      const s1 = resolveAnalyticsWindow('1S', ref);
      expect(s1.bucketGranularity).toBe('week');
      expect(s1.ttlSeconds).toBe(900);

      const y1 = resolveAnalyticsWindow('1Y', ref);
      expect(y1.bucketGranularity).toBe('month');
    });

    it('menghitung delta persentase tanpa NaN saat periode pembanding kosong', () => {
      expect(calculateDelta(91.4, 89.3)).toBe(2.1);
      expect(calculateDelta(87.0, 88.5)).toBe(-1.5);
      expect(calculateDelta(90.0, null)).toBeNull();
      expect(calculateDelta(null, 85.0)).toBeNull();
    });
  });

  describe('2. Pemisahan Jujur Live vs Backfill (Punctuality)', () => {
    it('menghitung keterlambatan HANYA dari sesi live dan menjaga transparansi cakupan backfill', () => {
      const summary = computeLivePunctuality({
        totalRecords: 1000,
        liveRecords: 200,
        liveLateRecords: 10,
        totalLateMinutes: 120,
      });

      expect(summary.live_records).toBe(200);
      expect(summary.backfill_records).toBe(800);
      expect(summary.live_coverage_pct).toBe(20);
      expect(summary.backfill_coverage_pct).toBe(80);
      // 10 / 200 = 5% (BUKAN 10 / 1000 = 1%!)
      expect(summary.late_pct).toBe(5);
      expect(summary.on_time_pct).toBe(95);
      expect(summary.avg_late_minutes).toBe(12);
    });

    it('mengembalikan late_pct = null saat 100% data adalah hasil backfill (liveRecords = 0)', () => {
      const summary = computeLivePunctuality({
        totalRecords: 500,
        liveRecords: 0,
        liveLateRecords: 0,
      });

      expect(summary.backfill_coverage_pct).toBe(100);
      expect(summary.late_pct).toBeNull();
      expect(summary.on_time_pct).toBeNull();
    });
  });

  describe('3. Komposisi Ketidakhadiran (S/I/A/D)', () => {
    it('menghitung proporsi S/I/A/D dengan total tepat 100% dan aman jika 0 ketidakhadiran', () => {
      const mix = computeAbsenceMix({ hadir: 90, sakit: 4, izin: 2, alpa: 3, dispen: 1 });
      expect(mix.total_non_hadir).toBe(10);
      expect(mix.sakit.pct).toBe(40);
      expect(mix.izin.pct).toBe(20);
      expect(mix.alpa.pct).toBe(30);
      expect(mix.dispen.pct).toBe(10);

      const empty = computeAbsenceMix({ hadir: 50, sakit: 0, izin: 0, alpa: 0, dispen: 0 });
      expect(empty.total_non_hadir).toBe(0);
      expect(empty.alpa.pct).toBe(0);
    });
  });

  describe('4. Matriks 4 Kuadran Siswa & EWS Alpa Streak', () => {
    it('mengklasifikasikan batas 4 Kuadran Siswa (85%) secara akurat termasuk data parsial', () => {
      expect(classifyStudentQuadrant(92, 90)).toBe('Q1_TELADAN');
      expect(classifyStudentQuadrant(88, 70)).toBe('Q2_AKADEMIK_KUAT');
      expect(classifyStudentQuadrant(72, 95)).toBe('Q3_INDIKASI_BOLOS');
      expect(classifyStudentQuadrant(65, 60)).toBe('Q4_AT_RISK');
      // Jika belum ada data non-KBM, jangan salah masukkan ke Q2
      expect(classifyStudentQuadrant(90, null)).toBe('Q1_TELADAN');
      expect(classifyStudentQuadrant(70, null)).toBe('Q4_AT_RISK');
      expect(classifyStudentQuadrant(null, null)).toBe('UNCLASSIFIED');
    });

    it('mendeteksi alpa berturut-turut (streak) melewati akhir pekan (Jumat -> Senin)', () => {
      // Jumat 2026-08-07 -> Senin 2026-08-10 -> Selasa 2026-08-11 = streak 3
      const streak = computeMaxAlpaStreak(['2026-08-07', '2026-08-10', '2026-08-11', '2026-08-20']);
      expect(streak).toBe(3);

      // Tidak berturut-turut
      expect(computeMaxAlpaStreak(['2026-08-03', '2026-08-10'])).toBe(1);
      expect(computeMaxAlpaStreak([])).toBe(0);
    });

    it('mengurutkan daftar EWS dari risiko paling kritis (HIGH -> streak -> totalAlpa)', () => {
      const { quadrants, ewsList, streakAlertCount } = evaluateStudentsHolistic([
        {
          siswa_id: 's-teladan',
          nama_siswa: 'Ayu',
          nis: '001',
          kelas_id: 'k1',
          kelas_nama: 'XI TKJ 1',
          tingkat: 11,
          jurusan_id: 'j1',
          jurusan_nama: 'TKJ',
          kbm: { hadir: 19, sakit: 1, izin: 0, alpa: 0, dispen: 0 },
          non_kbm: { hadir: 10, sakit: 0, izin: 0, alpa: 0, dispen: 0 },
          alpa_dates: [],
        },
        {
          siswa_id: 's-bolos',
          nama_siswa: 'Andi',
          nis: '002',
          kelas_id: 'k1',
          kelas_nama: 'XI TKJ 1',
          tingkat: 11,
          jurusan_id: 'j1',
          jurusan_nama: 'TKJ',
          kbm: { hadir: 14, sakit: 0, izin: 0, alpa: 6, dispen: 0 },
          non_kbm: { hadir: 10, sakit: 0, izin: 0, alpa: 0, dispen: 0 },
          alpa_dates: ['2026-08-03', '2026-08-04'],
        },
        {
          siswa_id: 's-kritis',
          nama_siswa: 'Budi',
          nis: '003',
          kelas_id: 'k2',
          kelas_nama: 'XII TP 2',
          tingkat: 12,
          jurusan_id: 'j2',
          jurusan_nama: 'TP',
          kbm: { hadir: 12, sakit: 1, izin: 0, alpa: 7, dispen: 0 },
          non_kbm: { hadir: 5, sakit: 0, izin: 0, alpa: 5, dispen: 0 },
          alpa_dates: ['2026-08-03', '2026-08-04', '2026-08-05'],
        },
      ]);

      expect(quadrants.Q1_TELADAN).toBe(1);
      expect(quadrants.Q3_INDIKASI_BOLOS).toBe(1);
      expect(quadrants.Q4_AT_RISK).toBe(1);
      expect(streakAlertCount).toBe(1);
      expect(ewsList).toHaveLength(2);
      expect(ewsList[0].siswa_id).toBe('s-kritis');
      expect(ewsList[0].risk_level).toBe('HIGH');
      expect(ewsList[0].alpa_streak).toBe(3);
    });
  });

  describe('5. Matriks 4 Kuadran Guru & Impact Map Jam Kosong', () => {
    it('mengklasifikasikan 4 Kuadran Guru sesuai realisasi JP, kehadiran gerbang, dan Alpa/Sakit', () => {
      expect(
        classifyTeacherQuadrant({
          realisasiJpPct: 95,
          kbmHadirPct: 96,
          gerbangHadirPct: 95,
          totalAlpa: 0,
          totalSakitIzin: 0,
        }).quadrant
      ).toBe('Q1_KONSISTEN');

      expect(
        classifyTeacherQuadrant({
          realisasiJpPct: 68,
          kbmHadirPct: 70,
          gerbangHadirPct: 92,
          totalAlpa: 1,
          totalSakitIzin: 0,
        }).quadrant
      ).toBe('Q2_KBM_TERTUNDA');

      expect(
        classifyTeacherQuadrant({
          realisasiJpPct: 82,
          kbmHadirPct: 82,
          gerbangHadirPct: null,
          totalAlpa: 0,
          totalSakitIzin: 4,
        }).quadrant
      ).toBe('Q3_RENTAN_SI');

      expect(
        classifyTeacherQuadrant({
          realisasiJpPct: 60,
          kbmHadirPct: 62,
          gerbangHadirPct: 65,
          totalAlpa: 4,
          totalSakitIzin: 1,
        }).quadrant
      ).toBe('Q4_PRIORITAS_SUPERVISI');
    });

    it('mengurutkan guru prioritas supervisi di atas & Impact Map dari JP kosong terbanyak', () => {
      const { quadrants, teachers } = evaluateTeachersHolistic([
        {
          guru_id: 'g-1',
          nama_guru: 'Bu Teladan',
          nip: '111',
          jp_rencana: 40,
          jp_terlaksana: 38,
          kbm: { hadir: 19, sakit: 0, izin: 1, alpa: 0, dispen: 0 },
          gerbang_hadir: 18,
          gerbang_total: 18,
          live_records: 10,
          live_late_records: 0,
        },
        {
          guru_id: 'g-2',
          nama_guru: 'Pak Supervisi',
          nip: '222',
          jp_rencana: 40,
          jp_terlaksana: 24,
          kbm: { hadir: 12, sakit: 1, izin: 0, alpa: 4, dispen: 0 },
          gerbang_hadir: 10,
          gerbang_total: 18,
          live_records: 5,
          live_late_records: 2,
        },
      ]);

      expect(quadrants.Q1_KONSISTEN).toBe(1);
      expect(quadrants.Q4_PRIORITAS_SUPERVISI).toBe(1);
      expect(teachers[0].guru_id).toBe('g-2');

      const impact = buildTeacherImpactMap([
        { kelas_id: 'k1', kelas_nama: 'X TO 1', mapel_id: 'm1', mapel_nama: 'Matematika', missed_sessions: 2, missed_jp: 4 },
        { kelas_id: 'k2', kelas_nama: 'XI TKJ 1', mapel_id: 'm2', mapel_nama: 'AIJ', missed_sessions: 3, missed_jp: 8 },
        { kelas_id: 'k3', kelas_nama: 'XII TAV 1', mapel_id: 'm3', mapel_nama: 'Produktif', missed_sessions: 0, missed_jp: 0 },
      ]);

      expect(impact).toHaveLength(2);
      expect(impact[0].kelas_nama).toBe('XI TKJ 1');
      expect(impact[0].missed_jp).toBe(8);
    });
  });

  describe('6. Skor Risiko Holistik 360° & Guard Titik Tren Parsial', () => {
    it('mengangkat siswa kehadiran tinggi yang punya mapel merah berat / pelanggaran tinggi / BK aktif ke daftar EWS', () => {
      const rows = [
        {
          siswa_id: 's-rajin-merah',
          nama_siswa: 'Citra',
          nis: '101',
          kelas_id: 'k1',
          kelas_nama: 'X AKL 1',
          tingkat: 10,
          jurusan_id: 'j1',
          jurusan_nama: 'AKL',
          kbm: { hadir: 20, sakit: 0, izin: 0, alpa: 0, dispen: 0 },
          non_kbm: { hadir: 10, sakit: 0, izin: 0, alpa: 0, dispen: 0 },
          alpa_dates: [],
        },
        {
          siswa_id: 's-at-risk-360',
          nama_siswa: 'Deni',
          nis: '102',
          kelas_id: 'k1',
          kelas_nama: 'X AKL 1',
          tingkat: 10,
          jurusan_id: 'j1',
          jurusan_nama: 'AKL',
          kbm: { hadir: 14, sakit: 0, izin: 0, alpa: 6, dispen: 0 },
          non_kbm: { hadir: 6, sakit: 0, izin: 0, alpa: 4, dispen: 0 },
          alpa_dates: ['2026-08-03', '2026-08-04', '2026-08-05'],
        },
      ];

      const { ewsList: baseEws } = evaluateStudentsHolistic(rows);
      expect(baseEws).toHaveLength(1);

      const signals = new Map([
        [
          's-rajin-merah',
          {
            pelanggaran_poin: 0,
            pelanggaran_count: 0,
            bk_active_count: 0,
            bk_total_count: 0,
            mapel_merah_count: 4,
          },
        ],
        [
          's-at-risk-360',
          {
            pelanggaran_poin: 60,
            pelanggaran_count: 3,
            bk_active_count: 1,
            bk_total_count: 2,
            mapel_merah_count: 3,
          },
        ],
      ]);

      const { ewsList: merged, summary } = mergeHolisticSignals(baseEws, rows, signals);
      expect(merged).toHaveLength(2);
      expect(summary.mapel_merah_students).toBe(2);
      expect(summary.mapel_merah_berat_students).toBe(2);
      expect(summary.pelanggaran_tinggi_students).toBe(1);
      expect(summary.bk_active_students).toBe(1);
      expect(summary.multi_signal_students).toBe(1);
      expect(merged[0].siswa_id).toBe('s-at-risk-360');
      expect((merged[0].risk_score || 0)).toBeGreaterThan(70);

      const citra = merged.find((m) => m.siswa_id === 's-rajin-merah');
      expect(citra).toBeDefined();
      expect(citra?.recommended_action).toContain('Remedial');

      const direct = computeStudentRiskScore({
        kbmPct: 95,
        nonKbmPct: 95,
        totalAlpa: 0,
        alpaStreak: 0,
        signals: { pelanggaran_poin: 55, bk_active_count: 1, mapel_merah_count: 3 },
      });
      expect(direct.score).toBe(40);
      expect(direct.factors).toHaveLength(3);
    });

    it('menandai bucket terakhir yang belum lengkap / jatuh ke 0% sebagai is_partial dan menyembunyikan pct semu', () => {
      const raw = [
        { bucket: '2026-11-09', kbm_total: 1000, non_kbm_total: 400, kbm_pct: 91.2, non_kbm_pct: 85.5 },
        { bucket: '2026-11-16', kbm_total: 980, non_kbm_total: 410, kbm_pct: 90.0, non_kbm_pct: 86.1 },
        { bucket: '2026-11-23', kbm_total: 1020, non_kbm_total: 390, kbm_pct: 90.4, non_kbm_pct: 86.4 },
        { bucket: '2026-11-30', kbm_total: 0, non_kbm_total: 12, kbm_pct: null, non_kbm_pct: 0 },
      ];

      const cleaned = flagPartialTrailingBucket(raw);
      expect(cleaned[2].is_partial).toBe(false);
      expect(cleaned[2].non_kbm_pct).toBe(86.4);
      expect(cleaned[3].is_partial).toBe(true);
      expect(cleaned[3].non_kbm_pct).toBeNull();

      // Mode harian 1M: beberapa hari beruntun di ujung kanan bernilai 0% (sesi terjadwal belum diisi)
      const multiDayTail = [
        { bucket: '2026-11-25', kbm_total: 400, non_kbm_total: 200, kbm_pct: 91, non_kbm_pct: 85 },
        { bucket: '2026-11-26', kbm_total: 410, non_kbm_total: 210, kbm_pct: 92, non_kbm_pct: 87 },
        { bucket: '2026-11-27', kbm_total: 405, non_kbm_total: 195, kbm_pct: 94, non_kbm_pct: 89 },
        { bucket: '2026-11-30', kbm_total: 0, non_kbm_total: 180, kbm_pct: null, non_kbm_pct: 0 },
        { bucket: '2026-12-01', kbm_total: 0, non_kbm_total: 180, kbm_pct: null, non_kbm_pct: 0 },
        { bucket: '2026-12-03', kbm_total: 0, non_kbm_total: 180, kbm_pct: null, non_kbm_pct: 0 },
      ];
      const cleanedDaily = flagPartialTrailingBucket(multiDayTail);
      expect(cleanedDaily[2].non_kbm_pct).toBe(89);
      expect(cleanedDaily[3].non_kbm_pct).toBeNull();
      expect(cleanedDaily[4].non_kbm_pct).toBeNull();
      expect(cleanedDaily[5].non_kbm_pct).toBeNull();
    });

    it('menghitung total_alpa berbasis hari unik (bukan inflasi sesi) & tidak menghukum DISPEN pada persentase hadir', () => {
      const rateWithDispen = computeAttendanceRate({
        hadir: 18,
        sakit: 0,
        izin: 0,
        alpa: 0,
        dispen: 2,
      });
      expect(rateWithDispen).toBe(100);

      const { ewsList } = evaluateStudentsHolistic([
        {
          siswa_id: 's-multi-sesi',
          nama_siswa: 'Siswa Uji',
          nis: '999',
          kelas_id: 'k1',
          kelas_nama: 'X TJK 1',
          tingkat: 10,
          jurusan_id: 'j1',
          jurusan_nama: 'TJKT',
          kbm: { hadir: 40, sakit: 0, izin: 0, alpa: 32, dispen: 0 },
          non_kbm: { hadir: 8, sakit: 0, izin: 0, alpa: 8, dispen: 0 },
          alpa_dates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'],
        },
      ]);

      expect(ewsList).toHaveLength(1);
      expect(ewsList[0].total_alpa).toBe(5);
      expect(ewsList[0].alpa_sessions).toBe(40);
      expect(resolveDailyAndSessionAlpa({
        kbm: { hadir: 0, sakit: 0, izin: 0, alpa: 12, dispen: 0 },
        non_kbm: { hadir: 0, sakit: 0, izin: 0, alpa: 3, dispen: 0 },
        alpa_dates: ['2026-12-01', '2026-12-02'],
      })).toEqual({ dailyAlpa: 2, sessionAlpa: 15 });
    });
  });
});
