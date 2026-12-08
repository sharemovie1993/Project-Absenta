/**
 * 🧮 Holistic Analytics Pure Calculation Engine ("Dapur Perhitungan")
 * 100% Pure TypeScript — zero Prisma / Redis / I/O dependencies.
 * Didesain untuk diuji secara deterministik melalui Jest unit tests.
 */

export type AnalyticsScope = '1W' | '1M' | '1S' | '1Y';

export type StudentQuadrantCode =
  | 'Q1_TELADAN'
  | 'Q2_AKADEMIK_KUAT'
  | 'Q3_INDIKASI_BOLOS'
  | 'Q4_AT_RISK'
  | 'UNCLASSIFIED';

export type TeacherQuadrantCode =
  | 'Q1_KONSISTEN'
  | 'Q2_KBM_TERTUNDA'
  | 'Q3_RENTAN_SI'
  | 'Q4_PRIORITAS_SUPERVISI';

export interface AnalyticsWindow {
  scope: AnalyticsScope;
  label: string;
  startDate: Date;
  endDate: Date;
  prevStartDate: Date;
  prevEndDate: Date;
  bucketGranularity: 'day' | 'week' | 'month';
  ttlSeconds: number;
}

export interface AttendanceStatusCounts {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  dispen: number;
}

export interface LivePunctualityInput {
  totalRecords: number;
  liveRecords: number;
  liveLateRecords: number;
  totalLateMinutes?: number;
}

export interface LivePunctualitySummary {
  live_records: number;
  backfill_records: number;
  live_coverage_pct: number;
  backfill_coverage_pct: number;
  late_count: number;
  late_pct: number | null; // null jika tidak ada data live
  on_time_pct: number | null;
  avg_late_minutes: number | null;
}

export interface StudentAggregateRow {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_id: string | null;
  kelas_nama: string;
  tingkat: number | null;
  jurusan_id: string | null;
  jurusan_nama: string | null;
  kbm: AttendanceStatusCounts;
  non_kbm: AttendanceStatusCounts;
  alpa_dates: string[]; // YYYY-MM-DD unik dimana siswa ALPA
}

export interface StudentEwsItem {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_nama: string;
  jurusan_nama: string | null;
  kbm_pct: number | null;
  non_kbm_pct: number | null;
  total_alpa: number;
  total_sakit: number;
  total_izin: number;
  alpa_streak: number;
  quadrant: StudentQuadrantCode;
  risk_level: 'HIGH' | 'MEDIUM' | 'LOW';
  recommended_action: string;
  // Sinyal Holistik 360° lintas-modul (diisi secara batch untuk daftar EWS)
  pelanggaran_poin?: number;
  pelanggaran_count?: number;
  bk_active_count?: number;
  bk_total_count?: number;
  mapel_merah_count?: number;
  // Skor risiko holistik 0-100 (kehadiran + pelanggaran + BK + nilai) & faktor penyumbangnya
  risk_score?: number;
  risk_factors?: string[];
}

export interface StudentSignals360 {
  pelanggaran_poin: number;
  pelanggaran_count: number;
  bk_active_count: number;
  bk_total_count: number;
  mapel_merah_count: number;
}

export interface Holistic360Summary {
  total_students: number;
  pelanggaran_students: number;
  pelanggaran_tinggi_students: number;
  bk_active_students: number;
  mapel_merah_students: number;
  mapel_merah_berat_students: number;
  multi_signal_students: number;
  attention_360_students: number;
}

export interface TeacherAggregateRow {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  jp_rencana: number;
  jp_terlaksana: number;
  kbm: AttendanceStatusCounts;
  gerbang_hadir: number;
  gerbang_total: number;
  live_records: number;
  live_late_records: number;
}

export interface TeacherImpactRawRow {
  kelas_id: string;
  kelas_nama: string;
  mapel_id: string | null;
  mapel_nama: string;
  missed_sessions: number;
  missed_jp: number;
}

export interface TeacherAnalyticsRow {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  jp_rencana: number;
  jp_terlaksana: number;
  realisasi_jp_pct: number;
  kbm_hadir_pct: number;
  gerbang_hadir_pct: number | null;
  total_alpa: number;
  total_sakit: number;
  total_izin: number;
  total_dispen: number;
  quadrant: TeacherQuadrantCode;
  recommended_action: string;
}

export const STUDENT_QUADRANT_THRESHOLD = 85;
/** Poin pelanggaran kumulatif periode yang dianggap tinggi (perlu pembinaan kedisiplinan). */
export const PELANGGARAN_POIN_TINGGI = 50;
/** Jumlah mapel nilai merah (<75) yang dianggap berat (perlu remedial terstruktur). */
export const MAPEL_MERAH_BERAT = 3;

/**
 * Hitung rentang waktu aktif dan rentang pembanding (previous period) untuk 1W / 1M / 1S / 1Y.
 */
export function resolveAnalyticsWindow(
  scope: AnalyticsScope,
  referenceDate: Date = new Date()
): AnalyticsWindow {
  const end = new Date(referenceDate);
  end.setUTCHours(23, 59, 59, 999);

  const start = new Date(end);
  let days = 7;
  let label = '1 Minggu Terakhir';
  let bucketGranularity: 'day' | 'week' | 'month' = 'day';
  let ttlSeconds = 300; // 5 menit

  switch (scope) {
    case '1W':
      days = 7;
      label = '1 Minggu Terakhir';
      bucketGranularity = 'day';
      ttlSeconds = 300;
      break;
    case '1M':
      days = 30;
      label = '1 Bulan Terakhir';
      bucketGranularity = 'day';
      ttlSeconds = 600;
      break;
    case '1S':
      days = 180;
      label = '1 Semester (6 Bulan)';
      bucketGranularity = 'week';
      ttlSeconds = 900;
      break;
    case '1Y':
      days = 365;
      label = '1 Tahun Ajaran (12 Bulan)';
      bucketGranularity = 'month';
      ttlSeconds = 900;
      break;
  }

  start.setUTCDate(start.getUTCDate() - (days - 1));
  start.setUTCHours(0, 0, 0, 0);

  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setUTCDate(prevStart.getUTCDate() - (days - 1));
  prevStart.setUTCHours(0, 0, 0, 0);

  return {
    scope,
    label,
    startDate: start,
    endDate: end,
    prevStartDate: prevStart,
    prevEndDate: prevEnd,
    bucketGranularity,
    ttlSeconds,
  };
}

export function sumCounts(c: AttendanceStatusCounts): number {
  return (c.hadir || 0) + (c.sakit || 0) + (c.izin || 0) + (c.alpa || 0) + (c.dispen || 0);
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeAttendanceRate(c: AttendanceStatusCounts): number | null {
  const total = sumCounts(c);
  if (total <= 0) return null;
  return round1((c.hadir / total) * 100);
}

/**
 * Hitung delta antara periode saat ini vs periode sebelumnya (point percentage).
 * Mengembalikan null jika salah satu periode tidak memiliki data.
 */
export function calculateDelta(currentPct: number | null, previousPct: number | null): number | null {
  if (currentPct === null || previousPct === null) return null;
  return round1(currentPct - previousPct);
}

/**
 * Pisahkan secara jujur metrik ketepatan waktu hanya dari sesi LIVE (non-backfill).
 */
export function computeLivePunctuality(input: LivePunctualityInput): LivePunctualitySummary {
  const total = Math.max(0, input.totalRecords || 0);
  const live = Math.min(total, Math.max(0, input.liveRecords || 0));
  const backfill = Math.max(0, total - live);
  const late = Math.min(live, Math.max(0, input.liveLateRecords || 0));

  const liveCoverage = total > 0 ? round1((live / total) * 100) : 0;
  const backfillCoverage = total > 0 ? round1(100 - liveCoverage) : 0;
  const latePct = live > 0 ? round1((late / live) * 100) : null;
  const onTimePct = latePct !== null ? round1(100 - latePct) : null;
  const avgLateMin =
    late > 0 && typeof input.totalLateMinutes === 'number'
      ? round1(input.totalLateMinutes / late)
      : null;

  return {
    live_records: live,
    backfill_records: backfill,
    live_coverage_pct: liveCoverage,
    backfill_coverage_pct: backfillCoverage,
    late_count: late,
    late_pct: latePct,
    on_time_pct: onTimePct,
    avg_late_minutes: avgLateMin,
  };
}

/**
 * Hitung proporsi komposisi ketidakhadiran (Sakit / Izin / Alpa / Dispen) agar total = 100% (atau 0%).
 */
export function computeAbsenceMix(c: AttendanceStatusCounts) {
  const totalNonHadir = (c.sakit || 0) + (c.izin || 0) + (c.alpa || 0) + (c.dispen || 0);
  if (totalNonHadir <= 0) {
    return {
      total_non_hadir: 0,
      sakit: { count: 0, pct: 0 },
      izin: { count: 0, pct: 0 },
      alpa: { count: 0, pct: 0 },
      dispen: { count: 0, pct: 0 },
    };
  }
  const sakitPct = round1((c.sakit / totalNonHadir) * 100);
  const izinPct = round1((c.izin / totalNonHadir) * 100);
  const alpaPct = round1((c.alpa / totalNonHadir) * 100);
  const dispenPct = round1(Math.max(0, 100 - sakitPct - izinPct - alpaPct));

  return {
    total_non_hadir: totalNonHadir,
    sakit: { count: c.sakit, pct: sakitPct },
    izin: { count: c.izin, pct: izinPct },
    alpa: { count: c.alpa, pct: alpaPct },
    dispen: { count: c.dispen, pct: dispenPct },
  };
}

/**
 * Klasifikasi 4 Kuadran Kondisi Siswa (Akademik KBM vs Non-Akademik).
 * Jika salah satu dimensi belum memiliki data sama sekali, gunakan fallback yang adil
 * agar siswa tidak salah diklasifikasikan sebagai Q2/Q4.
 */
export function classifyStudentQuadrant(
  kbmPct: number | null,
  nonKbmPct: number | null,
  threshold: number = STUDENT_QUADRANT_THRESHOLD
): StudentQuadrantCode {
  if (kbmPct === null && nonKbmPct === null) return 'UNCLASSIFIED';
  if (kbmPct !== null && nonKbmPct === null) {
    return kbmPct >= threshold ? 'Q1_TELADAN' : 'Q4_AT_RISK';
  }
  if (kbmPct === null && nonKbmPct !== null) {
    return nonKbmPct >= threshold ? 'Q1_TELADAN' : 'Q2_AKADEMIK_KUAT';
  }

  const kbmHigh = kbmPct! >= threshold;
  const nonKbmHigh = nonKbmPct! >= threshold;

  if (kbmHigh && nonKbmHigh) return 'Q1_TELADAN';
  if (kbmHigh && !nonKbmHigh) return 'Q2_AKADEMIK_KUAT';
  if (!kbmHigh && nonKbmHigh) return 'Q3_INDIKASI_BOLOS';
  return 'Q4_AT_RISK';
}

/**
 * Hitung longest consecutive school-day ALPA streak (melewati hari Minggu / akhir pekan).
 * Contoh: Jumat (2026-08-07) + Senin (2026-08-10) -> diff 3 hari (Sabtu & Minggu libur) -> streak = 2.
 */
export function computeMaxAlpaStreak(alpaDatesIso: string[]): number {
  if (!alpaDatesIso || alpaDatesIso.length === 0) return 0;

  const uniqueSorted = Array.from(
    new Set(alpaDatesIso.map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();

  if (uniqueSorted.length === 0) return 0;

  let maxStreak = 1;
  let currentStreak = 1;

  for (let i = 1; i < uniqueSorted.length; i++) {
    const prev = new Date(`${uniqueSorted[i - 1]}T00:00:00.000Z`);
    const curr = new Date(`${uniqueSorted[i]}T00:00:00.000Z`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
    const prevDay = prev.getUTCDay(); // 5 = Jumat, 6 = Sabtu

    const isConsecutiveSchoolDay =
      diffDays === 1 ||
      (prevDay === 5 && diffDays <= 3) || // Jumat -> Senin
      (prevDay === 6 && diffDays <= 2);   // Sabtu -> Senin

    if (isConsecutiveSchoolDay) {
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else {
      currentStreak = 1;
    }
  }

  return maxStreak;
}

/**
 * Evaluasi seluruh siswa -> hitung 4 Kuadran & daftar prioritas Early Warning System (EWS).
 */
export function evaluateStudentsHolistic(rows: StudentAggregateRow[]): {
  quadrants: Record<StudentQuadrantCode, number>;
  ewsList: StudentEwsItem[];
  streakAlertCount: number;
} {
  const quadrants: Record<StudentQuadrantCode, number> = {
    Q1_TELADAN: 0,
    Q2_AKADEMIK_KUAT: 0,
    Q3_INDIKASI_BOLOS: 0,
    Q4_AT_RISK: 0,
    UNCLASSIFIED: 0,
  };

  const ewsList: StudentEwsItem[] = [];
  let streakAlertCount = 0;

  for (const r of rows) {
    const kbmPct = computeAttendanceRate(r.kbm);
    const nonKbmPct = computeAttendanceRate(r.non_kbm);
    const quadrant = classifyStudentQuadrant(kbmPct, nonKbmPct);
    quadrants[quadrant] += 1;

    const totalAlpa = (r.kbm.alpa || 0) + (r.non_kbm.alpa || 0);
    const totalSakit = (r.kbm.sakit || 0) + (r.non_kbm.sakit || 0);
    const totalIzin = (r.kbm.izin || 0) + (r.non_kbm.izin || 0);
    const streak = computeMaxAlpaStreak(r.alpa_dates);

    if (streak >= 3) streakAlertCount += 1;

    const needsAttention =
      quadrant === 'Q4_AT_RISK' ||
      quadrant === 'Q3_INDIKASI_BOLOS' ||
      streak >= 2 ||
      totalAlpa >= 3;

    if (needsAttention) {
      let riskLevel: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
      let action = 'Monitoring Wali Kelas';

      if (streak >= 3 || totalAlpa >= 6 || quadrant === 'Q4_AT_RISK') {
        riskLevel = 'HIGH';
        action = streak >= 3 || totalAlpa >= 6 ? 'SP1 / Home Visit & BK' : 'Panggil Ortu & Konseling BK';
      } else if (quadrant === 'Q3_INDIKASI_BOLOS') {
        riskLevel = 'MEDIUM';
        action = 'Sidak Piket (Indikasi Bolos KBM)';
      } else if (streak >= 2 || totalAlpa >= 3) {
        riskLevel = 'MEDIUM';
        action = 'Konfirmasi Ortu oleh Wali Kelas';
      }

      ewsList.push({
        siswa_id: r.siswa_id,
        nama_siswa: r.nama_siswa,
        nis: r.nis,
        kelas_nama: r.kelas_nama,
        jurusan_nama: r.jurusan_nama,
        kbm_pct: kbmPct,
        non_kbm_pct: nonKbmPct,
        total_alpa: totalAlpa,
        total_sakit: totalSakit,
        total_izin: totalIzin,
        alpa_streak: streak,
        quadrant,
        risk_level: riskLevel,
        recommended_action: action,
      });
    }
  }

  // Urutkan EWS dari paling kritis: HIGH dulu -> streak tertinggi -> totalAlpa tertinggi
  const riskRank = { HIGH: 3, MEDIUM: 2, LOW: 1 };
  ewsList.sort((a, b) => {
    if (riskRank[b.risk_level] !== riskRank[a.risk_level]) {
      return riskRank[b.risk_level] - riskRank[a.risk_level];
    }
    if (b.alpa_streak !== a.alpa_streak) return b.alpa_streak - a.alpa_streak;
    return b.total_alpa - a.total_alpa;
  });

  return { quadrants, ewsList, streakAlertCount };
}

const RISK_RANK: Record<'HIGH' | 'MEDIUM' | 'LOW', number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

/**
 * Skor risiko holistik 0-100 gabungan 4 dimensi:
 * kehadiran (maks 65), pelanggaran (maks 15), BK aktif (maks 10), nilai merah (maks 15) -> dibatasi 100.
 */
export function computeStudentRiskScore(p: {
  kbmPct: number | null;
  nonKbmPct: number | null;
  totalAlpa: number;
  alpaStreak: number;
  signals?: Partial<StudentSignals360> | null;
}): { score: number; factors: string[] } {
  const factors: string[] = [];
  let score = 0;

  if (p.kbmPct !== null && p.kbmPct < STUDENT_QUADRANT_THRESHOLD) {
    score += Math.min(30, STUDENT_QUADRANT_THRESHOLD - p.kbmPct);
    factors.push(`KBM ${p.kbmPct}%`);
  }
  if (p.nonKbmPct !== null && p.nonKbmPct < STUDENT_QUADRANT_THRESHOLD) {
    score += Math.min(10, (STUDENT_QUADRANT_THRESHOLD - p.nonKbmPct) * 0.5);
  }
  if (p.totalAlpa > 0) {
    score += Math.min(15, p.totalAlpa * 2.5);
    if (p.totalAlpa >= 3) factors.push(`${p.totalAlpa} Alpa`);
  }
  if (p.alpaStreak >= 3) {
    score += 10;
    factors.push(`Alpa beruntun ${p.alpaStreak} hari`);
  } else if (p.alpaStreak === 2) {
    score += 5;
  }

  const poin = p.signals?.pelanggaran_poin || 0;
  if (poin >= PELANGGARAN_POIN_TINGGI) {
    score += 15;
    factors.push(`Pelanggaran ${poin} poin`);
  } else if (poin >= 20) {
    score += 10;
    factors.push(`Pelanggaran ${poin} poin`);
  } else if (poin > 0) {
    score += 5;
  }

  if ((p.signals?.bk_active_count || 0) > 0) {
    score += 10;
    factors.push('Kasus BK aktif');
  }

  const merah = p.signals?.mapel_merah_count || 0;
  if (merah >= MAPEL_MERAH_BERAT) {
    score += 15;
    factors.push(`${merah} mapel merah`);
  } else if (merah > 0) {
    score += merah * 5;
    factors.push(`${merah} mapel merah`);
  }

  return { score: Math.min(100, Math.round(score)), factors };
}

function riskLevelFromScore(score: number): 'HIGH' | 'MEDIUM' | 'LOW' {
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'MEDIUM';
  return 'LOW';
}

/**
 * Gabungkan sinyal lintas-modul (pelanggaran, BK, nilai) ke daftar EWS berbasis kehadiran:
 * - Siswa yang sudah ada di EWS: dieskalasi bila skor holistik lebih tinggi, ditambah risk_score & faktor.
 * - Siswa yang kehadirannya baik namun punya sinyal kuat (poin tinggi / BK aktif / mapel merah berat)
 *   ikut dimasukkan sebagai EWS baru (sebelumnya tidak terdeteksi sama sekali).
 * Mengembalikan juga ringkasan 360 untuk seluruh siswa yang dievaluasi.
 */
export function mergeHolisticSignals(
  ewsList: StudentEwsItem[],
  rows: StudentAggregateRow[],
  signalsMap: Map<string, StudentSignals360>
): { ewsList: StudentEwsItem[]; summary: Holistic360Summary } {
  const summary: Holistic360Summary = {
    total_students: rows.length,
    pelanggaran_students: 0,
    pelanggaran_tinggi_students: 0,
    bk_active_students: 0,
    mapel_merah_students: 0,
    mapel_merah_berat_students: 0,
    multi_signal_students: 0,
    attention_360_students: 0,
  };

  const byId = new Map<string, StudentEwsItem>(ewsList.map((e) => [e.siswa_id, e]));
  const merged: StudentEwsItem[] = [];
  const seen = new Set<string>();

  for (const r of rows) {
    const sig = signalsMap.get(r.siswa_id);
    const poin = sig?.pelanggaran_poin || 0;
    const bkActive = sig?.bk_active_count || 0;
    const merah = sig?.mapel_merah_count || 0;

    const hasPelanggaran = poin > 0 || (sig?.pelanggaran_count || 0) > 0;
    const poinTinggi = poin >= PELANGGARAN_POIN_TINGGI;
    const merahBerat = merah >= MAPEL_MERAH_BERAT;
    if (hasPelanggaran) summary.pelanggaran_students += 1;
    if (poinTinggi) summary.pelanggaran_tinggi_students += 1;
    if (bkActive > 0) summary.bk_active_students += 1;
    if (merah > 0) summary.mapel_merah_students += 1;
    if (merahBerat) summary.mapel_merah_berat_students += 1;

    const signalTypes = [hasPelanggaran, bkActive > 0, merah > 0].filter(Boolean).length;
    if (signalTypes >= 2) summary.multi_signal_students += 1;

    const strongSignal = poinTinggi || bkActive > 0 || merahBerat;
    if (strongSignal) summary.attention_360_students += 1;

    const kbmPct = computeAttendanceRate(r.kbm);
    const nonKbmPct = computeAttendanceRate(r.non_kbm);
    const totalAlpa = (r.kbm.alpa || 0) + (r.non_kbm.alpa || 0);
    const streak = computeMaxAlpaStreak(r.alpa_dates);
    const { score, factors } = computeStudentRiskScore({
      kbmPct,
      nonKbmPct,
      totalAlpa,
      alpaStreak: streak,
      signals: sig,
    });

    const existing = byId.get(r.siswa_id);
    if (existing) {
      const scoreLevel = riskLevelFromScore(score);
      const level = RISK_RANK[scoreLevel] > RISK_RANK[existing.risk_level] ? scoreLevel : existing.risk_level;
      merged.push({ ...existing, risk_level: level, risk_score: score, risk_factors: factors });
      seen.add(r.siswa_id);
    } else if (strongSignal) {
      const quadrant = classifyStudentQuadrant(kbmPct, nonKbmPct);
      const action = merahBerat
        ? 'Remedial & Pendampingan Wali Kelas'
        : poinTinggi
        ? 'Pembinaan Kedisiplinan (Tatib & BK)'
        : 'Koordinasi Guru BK (Kasus Aktif)';
      merged.push({
        siswa_id: r.siswa_id,
        nama_siswa: r.nama_siswa,
        nis: r.nis,
        kelas_nama: r.kelas_nama,
        jurusan_nama: r.jurusan_nama,
        kbm_pct: kbmPct,
        non_kbm_pct: nonKbmPct,
        total_alpa: totalAlpa,
        total_sakit: (r.kbm.sakit || 0) + (r.non_kbm.sakit || 0),
        total_izin: (r.kbm.izin || 0) + (r.non_kbm.izin || 0),
        alpa_streak: streak,
        quadrant,
        risk_level: riskLevelFromScore(score) === 'LOW' ? 'MEDIUM' : riskLevelFromScore(score),
        recommended_action: action,
        risk_score: score,
        risk_factors: factors,
      });
      seen.add(r.siswa_id);
    }
  }

  merged.sort((a, b) => {
    if (RISK_RANK[b.risk_level] !== RISK_RANK[a.risk_level]) return RISK_RANK[b.risk_level] - RISK_RANK[a.risk_level];
    if ((b.risk_score || 0) !== (a.risk_score || 0)) return (b.risk_score || 0) - (a.risk_score || 0);
    if (b.alpa_streak !== a.alpa_streak) return b.alpa_streak - a.alpa_streak;
    return b.total_alpa - a.total_alpa;
  });

  return { ewsList: merged, summary };
}

/**
 * Tandai ekor bucket tren TERAKHIR yang datanya belum lengkap / sesi auto-generate belum diisi (0%)
 * agar grafik tidak terjun semu ke 0% (baik 1 minggu/hari terakhir pada mode 1S maupun beberapa hari
 * beruntun di ujung kanan pada mode harian 1M/1W).
 */
export function flagPartialTrailingBucket<
  T extends { kbm_total: number; non_kbm_total: number; kbm_pct: number | null; non_kbm_pct: number | null },
>(trend: T[], minRatio: number = 0.35): Array<T & { is_partial: boolean }> {
  const out = trend.map((t) => ({ ...t, is_partial: false }));
  if (out.length < 3) return out;

  const median = (vals: number[]) => {
    const s = vals.filter((v) => v > 0).sort((a, b) => a - b);
    if (s.length === 0) return 0;
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };

  const trimTrailingSeries = (
    getTotal: (item: (typeof out)[number]) => number,
    getPct: (item: (typeof out)[number]) => number | null,
    clearPct: (item: (typeof out)[number]) => void
  ) => {
    const healthy = out.filter((x) => {
      const p = getPct(x);
      return p !== null && p > 0;
    });
    if (healthy.length < 2) return;

    const medTotal = median(healthy.map(getTotal));
    const hasHealthyBaseline = healthy.some((x) => (getPct(x) ?? 0) >= 50);
    const minStopIdx = Math.max(1, Math.floor(out.length * 0.4));

    for (let i = out.length - 1; i >= minStopIdx; i--) {
      const item = out[i];
      const pct = getPct(item);
      const total = getTotal(item);
      if (pct === null) continue;

      const collapsedToZero = pct === 0 && hasHealthyBaseline;
      const isLastPartialVolume = i === out.length - 1 && medTotal > 0 && total < medTotal * minRatio;

      if (collapsedToZero || isLastPartialVolume) {
        clearPct(item);
        item.is_partial = true;
      } else {
        break;
      }
    }
  };

  trimTrailingSeries(
    (x) => x.kbm_total,
    (x) => x.kbm_pct,
    (x) => {
      x.kbm_pct = null;
    }
  );
  trimTrailingSeries(
    (x) => x.non_kbm_total,
    (x) => x.non_kbm_pct,
    (x) => {
      x.non_kbm_pct = null;
    }
  );

  return out;
}

/**
 * Klasifikasi 4 Kuadran Kondisi Guru (Realisasi KBM & Kedisiplinan).
 */
export function classifyTeacherQuadrant(params: {
  realisasiJpPct: number;
  kbmHadirPct: number;
  gerbangHadirPct: number | null;
  totalAlpa: number;
  totalSakitIzin: number;
}): { quadrant: TeacherQuadrantCode; recommended_action: string } {
  const { realisasiJpPct, kbmHadirPct, gerbangHadirPct, totalAlpa, totalSakitIzin } = params;
  const effectiveKbmPct = realisasiJpPct > 0 ? realisasiJpPct : kbmHadirPct;

  if (effectiveKbmPct >= 90 && totalAlpa === 0) {
    return {
      quadrant: 'Q1_KONSISTEN',
      recommended_action: 'Apresiasi / Realisasi TPG Aman',
    };
  }

  if (gerbangHadirPct !== null && gerbangHadirPct >= 85 && effectiveKbmPct < 75) {
    return {
      quadrant: 'Q2_KBM_TERTUNDA',
      recommended_action: 'Audit Jadwal / Delegasi Kelas',
    };
  }

  if (effectiveKbmPct < 75 || totalAlpa >= 3) {
    return {
      quadrant: 'Q4_PRIORITAS_SUPERVISI',
      recommended_action: 'Supervisi Kurikulum & Pembinaan Kepsek',
    };
  }

  if (totalSakitIzin >= 2) {
    return {
      quadrant: 'Q3_RENTAN_SI',
      recommended_action: 'Evaluasi Beban JP & Kesehatan',
    };
  }

  return {
    quadrant: 'Q1_KONSISTEN',
    recommended_action: 'Pertahankan Konsistensi KBM',
  };
}

/**
 * Evaluasi seluruh guru -> hasilkan 4 Kuadran & daftar prioritas pembinaan.
 */
export function evaluateTeachersHolistic(rows: TeacherAggregateRow[]): {
  quadrants: Record<TeacherQuadrantCode, number>;
  teachers: TeacherAnalyticsRow[];
} {
  const quadrants: Record<TeacherQuadrantCode, number> = {
    Q1_KONSISTEN: 0,
    Q2_KBM_TERTUNDA: 0,
    Q3_RENTAN_SI: 0,
    Q4_PRIORITAS_SUPERVISI: 0,
  };

  const teachers: TeacherAnalyticsRow[] = rows.map((r) => {
    const realisasiJpPct = r.jp_rencana > 0 ? round1(Math.min(100, (r.jp_terlaksana / r.jp_rencana) * 100)) : 0;
    const kbmHadirPct = computeAttendanceRate(r.kbm) ?? 0;
    const gerbangHadirPct = r.gerbang_total > 0 ? round1((r.gerbang_hadir / r.gerbang_total) * 100) : null;

    const { quadrant, recommended_action } = classifyTeacherQuadrant({
      realisasiJpPct,
      kbmHadirPct,
      gerbangHadirPct,
      totalAlpa: r.kbm.alpa,
      totalSakitIzin: r.kbm.sakit + r.kbm.izin,
    });

    quadrants[quadrant] += 1;

    return {
      guru_id: r.guru_id,
      nama_guru: r.nama_guru,
      nip: r.nip,
      jp_rencana: r.jp_rencana,
      jp_terlaksana: r.jp_terlaksana,
      realisasi_jp_pct: realisasiJpPct,
      kbm_hadir_pct: kbmHadirPct,
      gerbang_hadir_pct: gerbangHadirPct,
      total_alpa: r.kbm.alpa,
      total_sakit: r.kbm.sakit,
      total_izin: r.kbm.izin,
      total_dispen: r.kbm.dispen,
      quadrant,
      recommended_action,
    };
  });

  const quadPriority: Record<TeacherQuadrantCode, number> = {
    Q4_PRIORITAS_SUPERVISI: 4,
    Q2_KBM_TERTUNDA: 3,
    Q3_RENTAN_SI: 2,
    Q1_KONSISTEN: 1,
  };

  teachers.sort((a, b) => {
    if (quadPriority[b.quadrant] !== quadPriority[a.quadrant]) {
      return quadPriority[b.quadrant] - quadPriority[a.quadrant];
    }
    return a.realisasi_jp_pct - b.realisasi_jp_pct;
  });

  return { quadrants, teachers };
}

/**
 * Bangun Impact Map Jam Kosong (urutkan kelas & mapel paling sering terdampak ketidakhadiran guru).
 */
export function buildTeacherImpactMap(rows: TeacherImpactRawRow[], limit: number = 15) {
  return [...rows]
    .filter((r) => r.missed_jp > 0 || r.missed_sessions > 0)
    .sort((a, b) => b.missed_jp - a.missed_jp || b.missed_sessions - a.missed_sessions)
    .slice(0, limit);
}
