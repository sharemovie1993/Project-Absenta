import type { BkInstrumenDimensi, BkInstrumenQuestion } from '../../data/bk-asesmen-presets';

export interface DimensionScoreItem {
  kode: string;
  label: string;
  score: number;
  max_score: number;
  pct: number;
  deskripsi?: string;
  rekomendasi?: string;
}

export interface ComputedBkAsesmenResult {
  hasil_skor: string;
  keterangan: string;
  detail: {
    tipe_scoring: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
    kode_instrumen: string | null;
    total_questions: number;
    answered_count: number;
    dominant_label: string;
    holland_code?: string;
    burden_pct?: number;
    burden_category?: string;
    total_score?: number;
    max_total_score?: number;
    dimensions: DimensionScoreItem[];
    recommendation: string;
  };
}

function getMaxQuestionScore(q: BkInstrumenQuestion): number {
  if (q.tipe === 'YES_NO') return 1;
  if (q.tipe === 'LIKERT_4') return 4;
  if (q.tipe === 'LIKERT_5') return 5;
  if (q.tipe === 'SINGLE_CHOICE' && Array.isArray(q.options) && q.options.length > 0) {
    return Math.max(...q.options.map((o) => Number(o.skor ?? 1)));
  }
  return 1;
}

function isTruthyYes(val: unknown): boolean {
  if (val === true || val === 1) return true;
  const s = String(val ?? '').trim().toUpperCase();
  return s === 'YA' || s === 'YES' || s === 'TRUE' || s === '1';
}

export function computeBkAsesmenScore(
  instrumen: {
    kode?: string | null;
    nama: string;
    tipe_scoring: string;
    kategori_config: BkInstrumenDimensi[];
    questions_json: BkInstrumenQuestion[];
  },
  answersMap: Record<string, string | number | boolean>
): ComputedBkAsesmenResult {
  const kodeUpper = String(instrumen.kode || '').toUpperCase();
  const tipeScoring = (instrumen.tipe_scoring || 'DOMINANT_CATEGORY') as
    | 'DOMINANT_CATEGORY'
    | 'CHECKLIST_BURDEN'
    | 'LIKERT_SUM';
  const kategoriConfig = Array.isArray(instrumen.kategori_config) ? instrumen.kategori_config : [];
  const questions = Array.isArray(instrumen.questions_json) ? instrumen.questions_json : [];

  const dimScore = new Map<string, number>();
  const dimMax = new Map<string, number>();
  const dimMeta = new Map<string, BkInstrumenDimensi>();

  for (const k of kategoriConfig) {
    const code = String(k.kode || '').trim().toUpperCase();
    if (!code) continue;
    dimScore.set(code, 0);
    dimMax.set(code, 0);
    dimMeta.set(code, k);
  }

  let answeredCount = 0;
  let totalScore = 0;
  let maxTotalScore = 0;

  for (const q of questions) {
    const rawAns = answersMap?.[q.id];
    const hasAnswer = rawAns !== undefined && rawAns !== null && String(rawAns).trim() !== '';
    if (hasAnswer) answeredCount++;

    if (q.tipe === 'SINGLE_CHOICE' && Array.isArray(q.options)) {
      const dimsInQuestion = new Set<string>();
      for (const opt of q.options) {
        const dCode = String(opt.dimensi || q.dimensi || 'UMUM').trim().toUpperCase();
        const optScore = Number(opt.skor ?? 1);
        if (!dimScore.has(dCode)) {
          dimScore.set(dCode, 0);
          dimMax.set(dCode, 0);
          dimMeta.set(dCode, { kode: dCode, label: dCode });
        }
        if (q.options.some((o) => o.dimensi && o.dimensi !== q.options![0].dimensi)) {
          // Each option maps to its own dimension (e.g. V-A-K)
          if (!dimsInQuestion.has(dCode)) {
            dimMax.set(dCode, (dimMax.get(dCode) || 0) + optScore);
            dimsInQuestion.add(dCode);
          }
        }
      }
      if (!q.options.some((o) => o.dimensi && o.dimensi !== q.options![0].dimensi)) {
        const dCode = String(q.dimensi || q.options[0]?.dimensi || 'UMUM').trim().toUpperCase();
        dimMax.set(dCode, (dimMax.get(dCode) || 0) + getMaxQuestionScore(q));
      }

      maxTotalScore += getMaxQuestionScore(q);

      if (hasAnswer) {
        const ansStr = String(rawAns).trim();
        const selectedOpt = q.options.find(
          (o) => String(o.value).trim().toUpperCase() === ansStr.toUpperCase()
        );
        if (selectedOpt) {
          const dCode = String(selectedOpt.dimensi || q.dimensi || 'UMUM').trim().toUpperCase();
          const sc = Number(selectedOpt.skor ?? 1);
          dimScore.set(dCode, (dimScore.get(dCode) || 0) + sc);
          totalScore += sc;
        }
      }
    } else if (q.tipe === 'YES_NO') {
      const dCode = String(q.dimensi || 'UMUM').trim().toUpperCase();
      if (!dimScore.has(dCode)) {
        dimScore.set(dCode, 0);
        dimMax.set(dCode, 0);
        dimMeta.set(dCode, { kode: dCode, label: dCode });
      }
      dimMax.set(dCode, (dimMax.get(dCode) || 0) + 1);
      maxTotalScore += 1;

      if (hasAnswer && isTruthyYes(rawAns)) {
        dimScore.set(dCode, (dimScore.get(dCode) || 0) + 1);
        totalScore += 1;
      }
    } else {
      // LIKERT_4 / LIKERT_5
      const dCode = String(q.dimensi || 'UMUM').trim().toUpperCase();
      const maxVal = q.tipe === 'LIKERT_5' ? 5 : 4;
      if (!dimScore.has(dCode)) {
        dimScore.set(dCode, 0);
        dimMax.set(dCode, 0);
        dimMeta.set(dCode, { kode: dCode, label: dCode });
      }
      dimMax.set(dCode, (dimMax.get(dCode) || 0) + maxVal);
      maxTotalScore += maxVal;

      if (hasAnswer) {
        const num = Number(rawAns);
        const safeNum = Number.isFinite(num) ? Math.max(0, Math.min(maxVal, num)) : 0;
        dimScore.set(dCode, (dimScore.get(dCode) || 0) + safeNum);
        totalScore += safeNum;
      }
    }
  }

  const dimensions: DimensionScoreItem[] = Array.from(dimScore.entries()).map(([kode, score]) => {
    const meta = dimMeta.get(kode);
    const maxScore = dimMax.get(kode) || 0;
    const pct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    return {
      kode,
      label: meta?.label || kode,
      score,
      max_score: maxScore,
      pct,
      deskripsi: meta?.deskripsi,
      rekomendasi: meta?.rekomendasi,
    };
  });

  // Sort dimensions descending by score then pct
  const sortedDims = [...dimensions].sort((a, b) => b.score - a.score || b.pct - a.pct);

  if (tipeScoring === 'CHECKLIST_BURDEN') {
    const pct = questions.length > 0 ? Math.round((totalScore / questions.length) * 100) : 0;
    const category = pct > 25 ? 'Kritis / Tinggi' : pct >= 10 ? 'Sedang' : 'Ringan';
    const topDim = sortedDims[0];
    const recommendation =
      category === 'Ringan'
        ? 'Cukup diberikan pembinaan preventif berkala dan penguatan kebiasaan positif bersama wali kelas.'
        : category === 'Sedang'
        ? `Perlu dijadwalkan konseling perorangan atau bimbingan kelompok terarah, terutama pada aspek ${topDim?.label || 'utama'}.`
        : `Prioritaskan konseling individu mendalam bersama Guru BK dan koordinasikan tindak lanjut dengan Wali Kelas serta Orang Tua (fokus aspek ${topDim?.label || 'utama'}).`;

    const breakdownLines = dimensions
      .map((d) => `- ${d.label}: ${d.score}/${d.max_score} item (${d.pct}%)`)
      .join('\n');

    return {
      hasil_skor: `Beban Masalah ${pct}% (${category})`,
      keterangan: `Pengukuran ${instrumen.nama} dengan ${totalScore} butir terindikasi dari ${questions.length} butir (${pct}%).\n\nKategori Beban Masalah: ${category}.\n\nRincian Per Aspek:\n${breakdownLines}\n\nRekomendasi Layanan BK:\n${recommendation}`,
      detail: {
        tipe_scoring: 'CHECKLIST_BURDEN',
        kode_instrumen: instrumen.kode || null,
        total_questions: questions.length,
        answered_count: answeredCount,
        dominant_label: `${pct}% (${category})`,
        burden_pct: pct,
        burden_category: category,
        total_score: totalScore,
        max_total_score: maxTotalScore,
        dimensions,
        recommendation,
      },
    };
  }

  if (tipeScoring === 'LIKERT_SUM') {
    const pct = maxTotalScore > 0 ? Math.round((totalScore / maxTotalScore) * 100) : 0;
    const level = pct >= 75 ? 'Tinggi' : pct >= 50 ? 'Sedang' : 'Perlu Penguatan';
    const topDim = sortedDims[0];
    const recommendation =
      topDim?.rekomendasi ||
      `Gunakan hasil skor rata-rata (${pct}%) sebagai bahan diskusi penguatan pada sesi bimbingan siswa.`;

    const breakdownLines = dimensions
      .map((d) => `- ${d.label}: Skor ${d.score}/${d.max_score} (${d.pct}%)`)
      .join('\n');

    return {
      hasil_skor: `Skor Total ${totalScore}/${maxTotalScore} (${pct}% • ${level})`,
      keterangan: `Hasil pengukuran ${instrumen.nama} menunjukkan total skor ${totalScore} dari maksimal ${maxTotalScore} (${pct}% - Kategori ${level}).\n\nRincian Dimensi:\n${breakdownLines}\n\nRekomendasi:\n${recommendation}`,
      detail: {
        tipe_scoring: 'LIKERT_SUM',
        kode_instrumen: instrumen.kode || null,
        total_questions: questions.length,
        answered_count: answeredCount,
        dominant_label: `${pct}% (${level})`,
        total_score: totalScore,
        max_total_score: maxTotalScore,
        dimensions,
        recommendation,
      },
    };
  }

  // DOMINANT_CATEGORY (VAK, AKPD, RIASEC, Custom Category)
  if (kodeUpper === 'RIASEC') {
    const top3 = sortedDims.slice(0, 3);
    const hollandCode = top3.map((d) => d.kode.charAt(0)).join('-');
    const topLabel = sortedDims[0]?.label || hollandCode;
    const recommendation =
      sortedDims[0]?.rekomendasi ||
      `Arahkan perencanaan karir, jurusan studi lanjut, atau penempatan PKL sesuai kecenderungan tipe ${topLabel}.`;
    const breakdownLines = sortedDims
      .map((d) => `- ${d.label}: ${d.score}/${d.max_score} (${d.pct}%)`)
      .join('\n');

    return {
      hasil_skor: `Kode Minat Karir: ${hollandCode} (Dominan ${topLabel})`,
      keterangan: `Berdasarkan asesmen minat karir RIASEC, profil dominan siswa adalah kode ${hollandCode} dengan kecenderungan terkuat pada ${topLabel}.\n\nRincian Skor 6 Tipe Holland:\n${breakdownLines}\n\nRekomendasi Layanan BK & Penjurusan:\n${recommendation}`,
      detail: {
        tipe_scoring: 'DOMINANT_CATEGORY',
        kode_instrumen: instrumen.kode || null,
        total_questions: questions.length,
        answered_count: answeredCount,
        dominant_label: `${hollandCode} (${topLabel})`,
        holland_code: hollandCode,
        total_score: totalScore,
        max_total_score: maxTotalScore,
        dimensions: sortedDims,
        recommendation,
      },
    };
  }

  // Generic / VAK / AKPD Dominant Category
  const maxDimScore = sortedDims[0]?.score ?? 0;
  const topDoms = maxDimScore > 0 ? sortedDims.filter((d) => d.score === maxDimScore) : sortedDims.slice(0, 1);
  const dominantNames = topDoms.map((d) => d.label).join(' & ') || '-';
  const sumDimScores = dimensions.reduce((acc, d) => acc + d.score, 0);

  const normalizedDims: DimensionScoreItem[] = dimensions.map((d) => ({
    ...d,
    pct:
      kodeUpper === 'VAK' || kodeUpper === 'AKPD'
        ? sumDimScores > 0
          ? Math.round((d.score / sumDimScores) * 100)
          : 0
        : d.pct,
  }));

  const normalizedSorted = [...normalizedDims].sort((a, b) => b.score - a.score || b.pct - a.pct);
  const primaryDim = normalizedSorted[0];
  const recommendation =
    primaryDim?.rekomendasi ||
    `Berikan layanan bimbingan yang difokuskan pada aspek dominan ${dominantNames}.`;

  const breakdownLines = normalizedDims
    .map((d) => `- ${d.label}: ${d.pct}% (Skor: ${d.score})`)
    .join('\n');

  let hasilSkor = `Dominan ${dominantNames} (${primaryDim?.pct ?? 0}%)`;
  if (kodeUpper === 'VAK') {
    const v = normalizedDims.find((d) => d.kode === 'VISUAL')?.pct ?? 0;
    const a = normalizedDims.find((d) => d.kode === 'AUDITORI')?.pct ?? 0;
    const k = normalizedDims.find((d) => d.kode === 'KINESTETIK')?.pct ?? 0;
    hasilSkor = `Dominan ${dominantNames} (V:${v}%, A:${a}%, K:${k}%)`;
  } else if (kodeUpper === 'AKPD') {
    hasilSkor = `Kebutuhan Terbesar: ${dominantNames}`;
  } else if (kodeUpper === 'PEMINATAN_LANJUTAN') {
    hasilSkor = `Rencana Dominan: ${dominantNames} (${primaryDim?.pct ?? 0}%)`;
  }

  return {
    hasil_skor: hasilSkor,
    keterangan: `Hasil analisis ${instrumen.nama} menunjukkan kecenderungan utama pada ${dominantNames}.\n\nRincian Skor:\n${breakdownLines}\n\nRekomendasi Layanan BK:\n${recommendation}`,
    detail: {
      tipe_scoring: 'DOMINANT_CATEGORY',
      kode_instrumen: instrumen.kode || null,
      total_questions: questions.length,
      answered_count: answeredCount,
      dominant_label: dominantNames,
      total_score: totalScore,
      max_total_score: maxTotalScore,
      dimensions: normalizedDims,
      recommendation,
    },
  };
}
