import {
  buildAttendanceBlock,
  buildAcademicBlock,
  buildAchievementsBlock,
  buildVocationalBlock,
  buildKetarunaanBlock,
  parseInsightToggles,
  INSIGHT_MIN,
} from '../public-portal-insight.service';
import { buildKaihStats } from '../insight/insight-kaih.service';
import { buildEkologiStats } from '../insight/insight-ekologi.service';
import {
  buildEskulGlobalStats,
  buildEskulDetailStats,
  toEskulSlug,
} from '../insight/insight-eskul.service';
import type { HolisticThreePillarsRaw } from '@/modules/dashboard/services/holistic/holistic-analytics.repository';

const FORBIDDEN_KEYS = [
  'nama_siswa',
  'nama_guru',
  'nama_kelas',
  'siswa_id',
  'guru_id',
  'ews',
  'risk',
  'risiko',
  'lowest_subjects',
  'highest_subjects',
  'students_with_red',
  'bk_',
  'pelanggaran',
  'recent_prestasi',
  'kelas_nama',
  'mapel_nama',
];

function collectKeys(value: unknown, acc: string[] = []): string[] {
  if (Array.isArray(value)) {
    value.forEach((v) => collectKeys(v, acc));
  } else if (value && typeof value === 'object') {
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      acc.push(k);
      collectKeys(v, acc);
    });
  }
  return acc;
}

function expectNoSensitiveKeys(block: unknown) {
  const keys = collectKeys(block).map((k) => k.toLowerCase());
  FORBIDDEN_KEYS.forEach((bad) => {
    expect(keys.some((k) => k.includes(bad))).toBe(false);
  });
}

const academicRaw: HolisticThreePillarsRaw['academic'] = {
  period_label: '2026/2027 · Ganjil',
  is_fallback_period: false,
  avg_score: 79.94,
  pass_rate_pct: 84.9,
  default_kkm: 75,
  students_graded: 2051,
  students_fully_passed: 1087,
  students_with_red: 564,
  distribution: { unggul: 3500, baik: 8500, tuntas: 4500, belum_tuntas: 2940, total_entries: 19440 },
  lowest_subjects: [{ mapel_id: 'm1', mapel_nama: 'MP-KODING AI', avg_score: 59.7, red_count: 279, pass_pct: 40 }],
  highest_subjects: [{ mapel_id: 'm2', mapel_nama: 'Bahasa', avg_score: 92 }],
};

describe('PublicPortalInsight — privasi, ambang minimum & opt-in', () => {
  it('semua blok default MATI (opt-in) dan config rusak tetap aman', () => {
    expect(Object.values(parseInsightToggles(null)).every((v) => v === false)).toBe(true);
    expect(Object.values(parseInsightToggles('{rusak')).every((v) => v === false)).toBe(true);
    // Hanya `true` boolean eksplisit yang menyalakan; string "true" ditolak
    const t = parseInsightToggles(JSON.stringify({ attendance: true, academic: 'true', ketarunaan: 1 }));
    expect(t.attendance).toBe(true);
    expect(t.academic).toBe(false);
    expect(t.ketarunaan).toBe(false);
  });

  it('blok akademik: whitelist saja, tanpa mapel/jumlah siswa merah, distribusi total 100%', () => {
    const block = buildAcademicBlock(academicRaw);
    expect(block).not.toBeNull();
    expectNoSensitiveKeys(block);
    const d = block!.distribution_pct;
    expect(d.unggul + d.baik + d.tuntas + d.belum_tuntas).toBe(100);
    expect(block!.avg_score).toBe(79.9);
    expect(block!.pass_rate_pct).toBe(85);
  });

  it('blok akademik disembunyikan bila sampel nilai di bawah ambang', () => {
    const small = {
      ...academicRaw,
      distribution: { unggul: 5, baik: 5, tuntas: 5, belum_tuntas: 5, total_entries: INSIGHT_MIN.academicEntries - 1 },
    };
    expect(buildAcademicBlock(small)).toBeNull();
  });

  it('blok kehadiran: dibulatkan, titik tren kosong dibuang, ambang minimum record', () => {
    const counts = { hadir: 900, sakit: 40, izin: 30, alpa: 30, dispen: 0 };
    const block = buildAttendanceBlock({
      kbm: counts,
      non_kbm: { hadir: 80, sakit: 5, izin: 5, alpa: 10, dispen: 0 },
      total_records: 1000,
      trend: [
        { bucket: '2026-11-02', kbm_pct: 91.46, non_kbm_pct: 84.2 },
        { bucket: '2026-11-09', kbm_pct: null, non_kbm_pct: null },
      ],
    });
    expect(block!.kbm_pct).toBe(90);
    expect(block!.trend).toHaveLength(1);
    expect(block!.trend[0].kbm_pct).toBe(91);
    expectNoSensitiveKeys(block);

    expect(
      buildAttendanceBlock({
        kbm: counts,
        non_kbm: counts,
        total_records: INSIGHT_MIN.attendanceRecords - 1,
        trend: [],
      })
    ).toBeNull();
  });

  it('blok vokasi: tanpa angka karangan bila tracer/PKL di bawah ambang; SMA tidak tampil', () => {
    const base: HolisticThreePillarsRaw['vocational'] = {
      is_vocational_school: true,
      jenjang: 'SMK',
      pkl_total: 643,
      pkl_aktif: 88,
      pkl_selesai: 555,
      pkl_mitra_count: 181,
      ukk_certified_students: 0,
      ukk_avg_score: null,
      ukk_kompeten_pct: null,
      alumni_total: 1156,
      tracer_filled: 0,
      bekerja_count: 0,
      kuliah_count: 0,
      wirausaha_count: 0,
      mencari_count: 0,
      absorption_pct: null,
    };
    const block = buildVocationalBlock(base);
    expect(block!.pkl!.total).toBe(643);
    expect(block!.tracer).toBeNull(); // tidak ada fallback 64/22/11
    expect(block!.ukk).toBeNull();

    expect(buildVocationalBlock({ ...base, is_vocational_school: false })).toBeNull();
    expect(buildVocationalBlock({ ...base, pkl_total: 3, pkl_aktif: 1, pkl_selesai: 2 })).toBeNull();
  });

  it('blok prestasi hanya berupa jumlah (tanpa nama siswa) dan null bila nol', () => {
    const character = {
      pelanggaran_cases: 9,
      pelanggaran_students: 7,
      pelanggaran_total_poin: 120,
      top_pelanggaran_types: [{ jenis: 'Terlambat', count: 5 }],
      bk_total_sessions: 3,
      bk_active_cases: 1,
      bk_resolved_cases: 2,
      bk_resolution_pct: 66,
      prestasi_count: 12,
      prestasi_students: 10,
      recent_prestasi: [{ nama_prestasi: 'Juara 1', nama_siswa: 'Andi', kelas_nama: 'X TKJ 1' }],
    };
    const block = buildAchievementsBlock(character);
    expect(block).toEqual({ total_prestasi: 12 });
    expectNoSensitiveKeys(block);
    expect(buildAchievementsBlock({ ...character, prestasi_count: 0 })).toBeNull();
  });

  it('blok ketarunaan: persentase predikat total 100%, ambang minimum taruna', () => {
    const block = buildKetarunaanBlock({
      period_label: '2026/2027 · Ganjil',
      mode_pelatihan: 'SEMI_TARUNA',
      total: 120,
      avg_nilai_akhir: 78.456,
      predikat_counts: { A: 20, B: 70, C: 25, D: 5 },
      pilar_avg: { samapta: 72.34, pbb: 80.11, disiplin: 85.5, mental: 77.05 },
    });
    expect(block).not.toBeNull();
    const p = block!.predikat_pct;
    expect(p.A + p.B + p.C + p.D).toBe(100);
    expect(block!.avg_nilai_akhir).toBe(78.5);
    expectNoSensitiveKeys(block);

    expect(
      buildKetarunaanBlock({
        period_label: null,
        mode_pelatihan: null,
        total: INSIGHT_MIN.ketarunaanStudents - 1,
        avg_nilai_akhir: 80,
        predikat_counts: { A: 9 },
        pilar_avg: { samapta: 1, pbb: 1, disiplin: 1, mental: 1 },
      })
    ).toBeNull();
  });

  it('KAIH: menyembunyikan data di bawah ambang dan mengagregasi 7 kebiasaan + predikat', () => {
    expect(
      buildKaihStats({
        period_label: '2026/2027 · Ganjil',
        total_entries: 5,
        participating_students: 5,
        verified_entries: 2,
        avg_skor_harian: 5.5,
        habit_counts: { bangun_pagi: 5 },
        rekap_total: 0,
        predikat_counts: {},
        weekly_trend: [],
      })
    ).toBeNull();

    const kaih = buildKaihStats({
      period_label: '2026/2027 · Ganjil',
      total_entries: 100,
      participating_students: 40,
      verified_entries: 80,
      avg_skor_harian: 5.84,
      habit_counts: {
        bangun_pagi: 90,
        beribadah: 95,
        berolahraga: 70,
        makan_sehat: 85,
        gemar_belajar: 80,
        bermasyarakat: 60,
        tidur_cepat: 75,
      },
      rekap_total: 40,
      predikat_counts: { A: 15, B: 20, C: 4, D: 1 },
      weekly_trend: [
        { week: '2026-11-02', entries: 45, avg_skor: 5.71 },
        { week: '2026-11-09', entries: 4, avg_skor: 6.0 }, // di bawah ambang 10 -> dibuang
      ],
    });
    expect(kaih).not.toBeNull();
    expect(kaih!.habits).toHaveLength(7);
    expect(kaih!.weekly_trend).toHaveLength(1);
    expect(kaih!.predikat_pct!.A + kaih!.predikat_pct!.B + kaih!.predikat_pct!.C + kaih!.predikat_pct!.D).toBe(100);
    expectNoSensitiveKeys(kaih);
  });

  it('Ekologi: menyembunyikan predikat di bawah ambang dan menghitung sampah + aksi PRLH', () => {
    const eko = buildEkologiStats({
      period_label: '2026/2027 · Ganjil',
      zona_aktif: 14,
      kader_aktif: 28,
      total_inspeksi: 42,
      avg_skor_total: 84.33,
      avg_kebersihan: 21.5,
      avg_sanitasi: 20.8,
      avg_air: 21.0,
      avg_energi: 21.03,
      sampah_total_kg: 124.56,
      sampah_total_tx: 35,
      sampah_by_jenis: [
        { jenis: 'PLASTIK', kg: 54.12 },
        { jenis: 'ORGANIK', kg: 70.44 },
      ],
      tanaman_total: 120,
      tanaman_sehat: 112,
      aksi_total: 65,
      aksi_by_aspek: [{ aspek: 'PENGELOLAAN_SAMPAH', count: 30 }],
      rekap_total: 6, // di bawah ambang 10 -> predikat_pct = null
      predikat_counts: { A: 6 },
    });
    expect(eko).not.toBeNull();
    expect(eko!.predikat_pct).toBeNull();
    expect(eko!.bank_sampah.total_kg).toBe(124.6);
    expect(eko!.bank_sampah.by_jenis[0].jenis).toBe('ORGANIK');
    expectNoSensitiveKeys(eko);
  });

  it('Ekskul Global & Detail: slug bersih, ambang rata-rata hadir >=3 pertemuan, tanpa identitas', () => {
    expect(toEskulSlug('Pramuka & Paskibra (Inti)')).toBe('pramuka-paskibra-inti');

    const globalStats = buildEskulGlobalStats({
      period_label: '2026/2027 · Ganjil',
      items: [
        {
          id: 'e1',
          slug: 'pramuka',
          nama: 'Pramuka',
          jurusan_nama: null,
          anggota_count: 85,
          pertemuan_count: 10,
          avg_hadir: 72.4,
          proker_total: 6,
          proker_terlaksana: 4,
        },
      ],
      predikat_counts: { A: 50, B: 30, C: 5, D: 0 },
      predikat_total: 85,
    });
    expect(globalStats).not.toBeNull();
    expect(globalStats!.proker_terlaksana_pct).toBe(67);
    expect(globalStats!.predikat_pct!.A + globalStats!.predikat_pct!.B + globalStats!.predikat_pct!.C + globalStats!.predikat_pct!.D).toBe(100);

    const detail = buildEskulDetailStats({
      id: 'e1',
      nama: 'Pramuka',
      jurusan_nama: null,
      period_label: '2026/2027 · Ganjil',
      jadwal: [{ hari: ['JUMAT'], waktu_mulai: '14:00', waktu_selesai: '16:00' }],
      anggota_count: 85,
      pertemuan: [
        { tanggal: new Date('2026-11-01'), jumlah_hadir: 70 },
        { tanggal: new Date('2026-11-08'), jumlah_hadir: 75 },
      ], // < 3 pertemuan -> avg_hadir harus null
      proker_counts_by_status: { TERLAKSANA: 4, BERJALAN: 1, RENCANA: 1 },
      proker_counts_by_kategori: { LATIHAN_RUTIN: 4, LOMBA: 2 },
      predikat_counts: { A: 5, B: 3 },
      predikat_total: 8, // < 10 -> predikat_pct = null
    });
    expect(detail.avg_hadir).toBeNull();
    expect(detail.predikat_pct).toBeNull();
    expect(detail.proker_by_status.total).toBe(6);
  });
});
