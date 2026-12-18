import { CbtScoringEngine, type CbtScoringRuleItem } from '../../helpers/cbt-scoring.engine';

describe('CbtScoringEngine — Multi-Type ANBK/AKM Proportional Weighted Grading SSOT', () => {
  it('scores PG exact match and wrong answers accurately', () => {
    const rule: CbtScoringRuleItem = {
      id: 'q-pg',
      jenis_soal: 'PG',
      kunci_jawaban: 'C',
      bobot: 2,
    };

    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'c')).toMatchObject({
      is_filled: true,
      is_benar: true,
      is_parsial: false,
      rasio_skor: 1,
      skor_diperoleh: 2,
    });

    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'A')).toMatchObject({
      is_filled: true,
      is_benar: false,
      skor_diperoleh: 0,
    });
  });

  it('scores PG_KOMPLEKS proportionally with anti-select-all penalty', () => {
    const rule: CbtScoringRuleItem = {
      id: 'q-pgk',
      jenis_soal: 'PG_KOMPLEKS',
      kunci_jawaban: 'A,C',
      bobot: 4,
      opsi_jawaban_json: [
        { kode: 'A', teks: '1' },
        { kode: 'B', teks: '2' },
        { kode: 'C', teks: '3' },
        { kode: 'D', teks: '4' },
      ],
    };

    // Full match -> 4/4
    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'C,A')).toMatchObject({
      is_benar: true,
      rasio_skor: 1,
      skor_diperoleh: 4,
    });

    // 1 of 2 correct, 0 wrong -> 50% -> 2/4
    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'A')).toMatchObject({
      is_benar: false,
      is_parsial: true,
      rasio_skor: 0.5,
      skor_diperoleh: 2,
    });

    // Checking ALL 4 options must yield 0 (anti-gaming)
    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'A,B,C,D')).toMatchObject({
      is_benar: false,
      is_parsial: false,
      rasio_skor: 0,
      skor_diperoleh: 0,
    });
  });

  it('scores BENAR_SALAH table statements proportionally', () => {
    const rule: CbtScoringRuleItem = {
      id: 'q-bs',
      jenis_soal: 'BENAR_SALAH',
      kunci_jawaban: 'P1:B,P2:S,P3:B,P4:S',
      bobot: 4,
    };

    // 3 out of 4 statements right -> 0.75 * 4 = 3
    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'P1:B,P2:S,P3:B,P4:B')).toMatchObject({
      is_benar: false,
      is_parsial: true,
      rasio_skor: 0.75,
      skor_diperoleh: 3,
    });

    // 4 out of 4 right -> 4
    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'P1:B,P2:S,P3:B,P4:S')).toMatchObject({
      is_benar: true,
      skor_diperoleh: 4,
    });
  });

  it('scores MENJODOHKAN premise-pair matching proportionally', () => {
    const rule: CbtScoringRuleItem = {
      id: 'q-match',
      jenis_soal: 'MENJODOHKAN',
      kunci_jawaban: 'L1:R2,L2:R1',
      bobot: 2,
    };

    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'L1:R2,L2:R3')).toMatchObject({
      is_parsial: true,
      rasio_skor: 0.5,
      skor_diperoleh: 1,
    });

    expect(CbtScoringEngine.evaluateSingleQuestion(rule, 'L1:R2,L2:R1')).toMatchObject({
      is_benar: true,
      skor_diperoleh: 2,
    });
  });

  it('scores ISIAN_SINGKAT with multi-variants and numeric decimal comma/dot equivalence', () => {
    const textRule: CbtScoringRuleItem = {
      id: 'q-short-1',
      jenis_soal: 'ISIAN_SINGKAT',
      kunci_jawaban: 'Soekarno | Ir. Soekarno | Bung Karno',
      bobot: 2,
    };
    expect(CbtScoringEngine.evaluateSingleQuestion(textRule, '  ir.   soekarno ')).toMatchObject({
      is_benar: true,
      skor_diperoleh: 2,
    });

    const numRule: CbtScoringRuleItem = {
      id: 'q-short-2',
      jenis_soal: 'ISIAN_SINGKAT',
      kunci_jawaban: '12.5',
      bobot: 1,
    };
    expect(CbtScoringEngine.evaluateSingleQuestion(numRule, '12,5')).toMatchObject({
      is_benar: true,
      skor_diperoleh: 1,
    });
  });

  it('handles URAIAN pending manual grading and recalculates weighted total upon teacher grading', () => {
    const rules = new Map<string, CbtScoringRuleItem>([
      ['q1', { id: 'q1', jenis_soal: 'PG', kunci_jawaban: 'A', bobot: 2 }],
      ['q2', { id: 'q2', jenis_soal: 'URAIAN', kunci_jawaban: 'Rubrik konsep fotosintesis', bobot: 8 }],
    ]);

    // Initial submission before teacher grades essay: 2 / 10 = 20, pending_essay_count = 1
    const before = CbtScoringEngine.evaluateSubmission(rules, [
      { soal_id: 'q1', jawaban_siswa: 'A' },
      { soal_id: 'q2', jawaban_siswa: 'Tumbuhan mengubah cahaya menjadi energi kimia.' },
    ]);
    expect(before.raw_score).toBe(20);
    expect(before.has_essay).toBe(true);
    expect(before.pending_essay_count).toBe(1);

    // After teacher gives 6.5 / 8 on essay: (2 + 6.5) / 10 = 85, pending_essay_count = 0
    const after = CbtScoringEngine.evaluateSubmission(rules, [
      { soal_id: 'q1', jawaban_siswa: 'A' },
      {
        soal_id: 'q2',
        jawaban_siswa: 'Tumbuhan mengubah cahaya menjadi energi kimia.',
        skor_manual: 6.5,
      },
    ]);
    expect(after.raw_score).toBe(85);
    expect(after.pending_essay_count).toBe(0);
    expect(after.essay_graded).toBe(1);
  });
});
