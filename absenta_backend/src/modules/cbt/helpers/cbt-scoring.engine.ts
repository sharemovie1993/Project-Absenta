export const CBT_JENIS_SOAL_VALUES = [
  'PG',
  'PG_KOMPLEKS',
  'BENAR_SALAH',
  'MENJODOHKAN',
  'ISIAN_SINGKAT',
  'URAIAN',
] as const;

export type CbtJenisSoalType = (typeof CBT_JENIS_SOAL_VALUES)[number];

export interface CbtOpsiPilihan {
  kode: string;
  teks: string;
  gambar_url?: string | null;
}

export interface CbtBenarSalahPernyataan {
  kode: string; // 'P1', 'P2', ...
  teks: string;
  gambar_url?: string | null;
}

export interface CbtBenarSalahPayload {
  label_benar: string;
  label_salah: string;
  pernyataan: CbtBenarSalahPernyataan[];
}

export interface CbtMenjodohkanNode {
  kode: string; // 'L1'..'Ln' or 'R1'..'Rm'
  teks: string;
  gambar_url?: string | null;
}

export interface CbtMenjodohkanPayload {
  premis: CbtMenjodohkanNode[];
  pasangan: CbtMenjodohkanNode[];
}

export interface CbtTextConfigPayload {
  placeholder?: string | null;
  case_sensitive?: boolean;
  max_chars?: number;
}

export interface CbtScoringRuleItem {
  id: string;
  nomor_urut?: number;
  jenis_soal: CbtJenisSoalType;
  kunci_jawaban: string;
  bobot: number;
  opsi_jawaban_json?: unknown;
  unit_pengajaran_id?: string | null;
}

export interface CbtQuestionEvaluationResult {
  jenis_soal: CbtJenisSoalType;
  is_filled: boolean;
  is_benar: boolean;
  is_parsial: boolean;
  rasio_skor: number; // 0..1
  bobot_maksimal: number;
  skor_diperoleh: number;
  perlu_koreksi_manual: boolean;
  skor_manual: number | null;
  kunci_jawaban: string;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

export function normalizeJenisSoal(raw: unknown): CbtJenisSoalType {
  const upper = String(raw || 'PG').trim().toUpperCase();
  if ((CBT_JENIS_SOAL_VALUES as readonly string[]).includes(upper)) {
    return upper as CbtJenisSoalType;
  }
  return 'PG';
}

/**
 * Parsing string pasangan key-value kompak seperti "P1:B,P2:S,P3:B" atau "L1:R2,L2:R1"
 * Juga mendukung format JSON object jika dikirim sebagai fallback.
 */
export function parseKeyValueAnswerMap(raw: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!raw) return map;

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const cleanK = String(k || '').trim().toUpperCase();
      const cleanV = String(v || '').trim().toUpperCase();
      if (cleanK && cleanV) map.set(cleanK, cleanV);
    }
    return map;
  }

  const str = String(raw).trim();
  if (!str) return map;

  if (str.startsWith('{') && str.endsWith('}')) {
    try {
      const parsed = JSON.parse(str);
      return parseKeyValueAnswerMap(parsed);
    } catch {
      // Lanjut ke parser kompak
    }
  }

  const tokens = str.split(/[,;\n]+/);
  for (const tok of tokens) {
    const idx = tok.indexOf(':');
    if (idx <= 0) continue;
    const k = tok.slice(0, idx).trim().toUpperCase();
    const v = tok.slice(idx + 1).trim().toUpperCase();
    if (k && v) {
      map.set(k, v);
    }
  }
  return map;
}

/**
 * Parsing daftar kode multi-pilihan seperti "A,C" atau '["A","C"]'
 */
export function parseMultiChoiceCodes(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((x) => String(x || '').trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();
  }
  const str = String(raw).trim();
  if (!str) return [];

  if (str.startsWith('[') && str.endsWith(']')) {
    try {
      const arr = JSON.parse(str);
      if (Array.isArray(arr)) return parseMultiChoiceCodes(arr);
    } catch {
      // fallback split
    }
  }

  return Array.from(
    new Set(
      str
        .split(/[,;|+\s]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    )
  ).sort();
}

function normalizeShortText(val: string, caseSensitive = false): string {
  const cleaned = String(val || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return caseSensitive ? cleaned : cleaned.toLowerCase();
}

function tryParseNumericEquivalent(val: string): number | null {
  const s = val.trim().replace(/\s+/g, '');
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(s)) return null;
  const normalized = s.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export class CbtScoringEngine {
  /**
   * Normalisasi & Validasi Payload Butir Soal untuk ke-6 Tipe Soal CBT
   */
  static normalizeAndValidateQuestionInput(input: {
    jenis_soal?: unknown;
    opsi_jawaban_json?: unknown;
    kunci_jawaban?: unknown;
    bobot?: unknown;
  }): {
    jenis_soal: CbtJenisSoalType;
    opsi_jawaban_json: unknown;
    kunci_jawaban: string;
    bobot: number;
  } {
    const jenis = normalizeJenisSoal(input.jenis_soal);
    const bobotRaw = Number(input.bobot);
    const bobot = Number.isFinite(bobotRaw) && bobotRaw >= 0.1 ? round2(bobotRaw) : 1.0;

    if (jenis === 'PG') {
      const rawOpts = Array.isArray(input.opsi_jawaban_json) ? input.opsi_jawaban_json : [];
      const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      const opsi: CbtOpsiPilihan[] = rawOpts.slice(0, 8).map((o: any, idx: number) => ({
        kode: letters[idx] || String.fromCharCode(65 + idx),
        teks: String(o?.teks ?? '').trim(),
        gambar_url: o?.gambar_url ? String(o.gambar_url).trim() : null,
      }));
      if (opsi.length < 2) {
        throw new Error('Soal Pilihan Ganda membutuhkan minimal 2 opsi jawaban (A & B).');
      }
      const validCodes = new Set(opsi.map((o) => o.kode));
      const key = String(input.kunci_jawaban || 'A').trim().toUpperCase();
      if (!validCodes.has(key)) {
        throw new Error(`Kunci jawaban "${key}" tidak sesuai dengan daftar opsi (${Array.from(validCodes).join(', ')}).`);
      }
      return { jenis_soal: 'PG', opsi_jawaban_json: opsi, kunci_jawaban: key, bobot };
    }

    if (jenis === 'PG_KOMPLEKS') {
      const rawOpts = Array.isArray(input.opsi_jawaban_json) ? input.opsi_jawaban_json : [];
      const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      const opsi: CbtOpsiPilihan[] = rawOpts.slice(0, 8).map((o: any, idx: number) => ({
        kode: letters[idx] || String.fromCharCode(65 + idx),
        teks: String(o?.teks ?? '').trim(),
        gambar_url: o?.gambar_url ? String(o.gambar_url).trim() : null,
      }));
      if (opsi.length < 2) {
        throw new Error('Soal Pilihan Ganda Kompleks membutuhkan minimal 2 opsi jawaban.');
      }
      const validCodes = new Set(opsi.map((o) => o.kode));
      const selectedKeys = parseMultiChoiceCodes(input.kunci_jawaban).filter((k) => validCodes.has(k));
      if (selectedKeys.length === 0) {
        throw new Error('Pilih minimal 1 kunci jawaban benar untuk soal Pilihan Ganda Kompleks.');
      }
      return {
        jenis_soal: 'PG_KOMPLEKS',
        opsi_jawaban_json: opsi,
        kunci_jawaban: selectedKeys.join(','),
        bobot,
      };
    }

    if (jenis === 'BENAR_SALAH') {
      const rawObj =
        input.opsi_jawaban_json && typeof input.opsi_jawaban_json === 'object' && !Array.isArray(input.opsi_jawaban_json)
          ? (input.opsi_jawaban_json as Record<string, any>)
          : { pernyataan: Array.isArray(input.opsi_jawaban_json) ? input.opsi_jawaban_json : [] };

      const labelBenar = String(rawObj.label_benar || 'Benar').trim().slice(0, 40) || 'Benar';
      const labelSalah = String(rawObj.label_salah || 'Salah').trim().slice(0, 40) || 'Salah';
      const rawStatements = Array.isArray(rawObj.pernyataan) ? rawObj.pernyataan : [];

      const pernyataan: CbtBenarSalahPernyataan[] = rawStatements
        .slice(0, 12)
        .map((p: any, idx: number) => ({
          kode: `P${idx + 1}`,
          teks: String(p?.teks ?? '').trim(),
          gambar_url: p?.gambar_url ? String(p.gambar_url).trim() : null,
        }))
        .filter((p: CbtBenarSalahPernyataan) => Boolean(p.teks || p.gambar_url))
        .map((p: CbtBenarSalahPernyataan, idx: number) => ({
          ...p,
          kode: `P${idx + 1}`,
        }));

      if (pernyataan.length === 0) {
        throw new Error('Soal Benar/Salah membutuhkan minimal 1 baris pernyataan.');
      }

      const rawKeyMap = parseKeyValueAnswerMap(input.kunci_jawaban);
      // Fallback jika hanya 1 pernyataan dan guru mengirim 'B' atau 'S'
      const singleRaw = String(input.kunci_jawaban || '').trim().toUpperCase();
      const keyPairs: string[] = pernyataan.map((p) => {
        const val =
          rawKeyMap.get(p.kode) ||
          (pernyataan.length === 1 && (singleRaw === 'B' || singleRaw === 'S') ? singleRaw : 'B');
        return `${p.kode}:${val === 'S' ? 'S' : 'B'}`;
      });

      const payload: CbtBenarSalahPayload = {
        label_benar: labelBenar,
        label_salah: labelSalah,
        pernyataan,
      };

      return {
        jenis_soal: 'BENAR_SALAH',
        opsi_jawaban_json: payload,
        kunci_jawaban: keyPairs.join(','),
        bobot,
      };
    }

    if (jenis === 'MENJODOHKAN') {
      const rawObj =
        input.opsi_jawaban_json && typeof input.opsi_jawaban_json === 'object' && !Array.isArray(input.opsi_jawaban_json)
          ? (input.opsi_jawaban_json as Record<string, any>)
          : {};

      const rawPremis = Array.isArray(rawObj.premis) ? rawObj.premis : [];
      const rawPasangan = Array.isArray(rawObj.pasangan) ? rawObj.pasangan : [];

      const premisCodeRemap = new Map<string, string>();
      const premis: CbtMenjodohkanNode[] = [];
      rawPremis.slice(0, 12).forEach((p: any, idx: number) => {
        const teks = String(p?.teks ?? '').trim();
        const gambarUrl = p?.gambar_url ? String(p.gambar_url).trim() : null;
        if (!teks && !gambarUrl) return;
        const newCode = `L${premis.length + 1}`;
        const oldCode = String(p?.kode || `L${idx + 1}`).trim().toUpperCase();
        premisCodeRemap.set(oldCode, newCode);
        premis.push({ kode: newCode, teks, gambar_url: gambarUrl });
      });

      const pasanganCodeRemap = new Map<string, string>();
      const pasangan: CbtMenjodohkanNode[] = [];
      rawPasangan.slice(0, 15).forEach((r: any, idx: number) => {
        const teks = String(r?.teks ?? '').trim();
        const gambarUrl = r?.gambar_url ? String(r.gambar_url).trim() : null;
        if (!teks && !gambarUrl) return;
        const newCode = `R${pasangan.length + 1}`;
        const oldCode = String(r?.kode || `R${idx + 1}`).trim().toUpperCase();
        pasanganCodeRemap.set(oldCode, newCode);
        pasangan.push({ kode: newCode, teks, gambar_url: gambarUrl });
      });

      if (premis.length < 2 || pasangan.length < 2) {
        throw new Error('Soal Menjodohkan membutuhkan minimal 2 premis (kiri) dan 2 pilihan pasangan (kanan).');
      }

      const rawKeyMap = parseKeyValueAnswerMap(input.kunci_jawaban);
      const validRightCodes = new Set(pasangan.map((r) => r.kode));
      const normalizedPairs: string[] = [];

      for (const [oldL, newL] of premisCodeRemap.entries()) {
        const rawTarget = rawKeyMap.get(oldL) || rawKeyMap.get(newL) || '';
        const mappedTarget = pasanganCodeRemap.get(rawTarget) || (validRightCodes.has(rawTarget) ? rawTarget : '');
        if (!mappedTarget) {
          throw new Error(`Premis ${newL} belum dipasangkan dengan kunci jawaban di kolom kanan.`);
        }
        normalizedPairs.push(`${newL}:${mappedTarget}`);
      }

      const payload: CbtMenjodohkanPayload = { premis, pasangan };
      return {
        jenis_soal: 'MENJODOHKAN',
        opsi_jawaban_json: payload,
        kunci_jawaban: normalizedPairs.join(','),
        bobot,
      };
    }

    if (jenis === 'ISIAN_SINGKAT') {
      const rawCfg =
        input.opsi_jawaban_json && typeof input.opsi_jawaban_json === 'object' && !Array.isArray(input.opsi_jawaban_json)
          ? (input.opsi_jawaban_json as Record<string, any>)
          : {};
      const variants = String(input.kunci_jawaban || '')
        .split('|')
        .map((v) => v.trim())
        .filter(Boolean);
      if (variants.length === 0) {
        throw new Error('Soal Isian Singkat wajib memiliki minimal 1 kunci jawaban.');
      }
      const cfg: CbtTextConfigPayload = {
        placeholder: rawCfg.placeholder ? String(rawCfg.placeholder).trim().slice(0, 150) : null,
        case_sensitive: Boolean(rawCfg.case_sensitive),
      };
      return {
        jenis_soal: 'ISIAN_SINGKAT',
        opsi_jawaban_json: cfg,
        kunci_jawaban: variants.join(' | '),
        bobot,
      };
    }

    // URAIAN (Esai)
    const rawCfg =
      input.opsi_jawaban_json && typeof input.opsi_jawaban_json === 'object' && !Array.isArray(input.opsi_jawaban_json)
        ? (input.opsi_jawaban_json as Record<string, any>)
        : {};
    const cfg: CbtTextConfigPayload = {
      placeholder: rawCfg.placeholder ? String(rawCfg.placeholder).trim().slice(0, 150) : null,
      max_chars: Number(rawCfg.max_chars) > 0 ? Math.min(10000, Number(rawCfg.max_chars)) : 4000,
    };
    const rubrik = String(input.kunci_jawaban || '').trim();
    return {
      jenis_soal: 'URAIAN',
      opsi_jawaban_json: cfg,
      kunci_jawaban: rubrik || '(Koreksi Manual Guru)',
      bobot,
    };
  }

  /**
   * Ekstrak seluruh URL gambar (stimulus + opsi PG/PGK + pernyataan B/S + premis/pasangan Menjodohkan)
   * untuk Reference-Counted Media Cleanup di Storage Engine.
   */
  static extractMediaUrlsFromQuestions(
    soalItems: Array<{ gambar_stimulus_url?: string | null; opsi_jawaban_json?: unknown }>
  ): string[] {
    const urls = new Set<string>();
    for (const s of soalItems || []) {
      if (s?.gambar_stimulus_url && typeof s.gambar_stimulus_url === 'string') {
        const clean = s.gambar_stimulus_url.trim();
        if (clean) urls.add(clean);
      }
      const raw = s?.opsi_jawaban_json;
      if (Array.isArray(raw)) {
        for (const opt of raw) {
          if (opt?.gambar_url && typeof opt.gambar_url === 'string' && opt.gambar_url.trim()) {
            urls.add(opt.gambar_url.trim());
          }
        }
      } else if (raw && typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        for (const listKey of ['pernyataan', 'premis', 'pasangan']) {
          const arr = obj[listKey];
          if (Array.isArray(arr)) {
            for (const node of arr) {
              if (node?.gambar_url && typeof node.gambar_url === 'string' && node.gambar_url.trim()) {
                urls.add(node.gambar_url.trim());
              }
            }
          }
        }
      }
    }
    return Array.from(urls);
  }

  /**
   * Pengacakan opsi deterministik yang aman untuk semua 6 jenis soal
   */
  static shuffleQuestionOptionsForStudent<T extends { id: string; jenis_soal?: unknown; opsi_jawaban_json?: unknown }>(
    question: T,
    siswaId: string,
    shuffleFn: <Item>(arr: Item[], seedStr: string) => Item[]
  ): T {
    const jenis = normalizeJenisSoal(question.jenis_soal);
    const raw = question.opsi_jawaban_json;

    if ((jenis === 'PG' || jenis === 'PG_KOMPLEKS') && Array.isArray(raw) && raw.length > 1) {
      return {
        ...question,
        opsi_jawaban_json: shuffleFn(raw, `${siswaId}:${question.id}:options`),
      };
    }

    if (jenis === 'MENJODOHKAN' && raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const mObj = raw as CbtMenjodohkanPayload;
      if (Array.isArray(mObj.pasangan) && mObj.pasangan.length > 1) {
        return {
          ...question,
          opsi_jawaban_json: {
            ...mObj,
            pasangan: shuffleFn(mObj.pasangan, `${siswaId}:${question.id}:matching_right`),
          },
        };
      }
    }

    return question;
  }

  /**
   * Evaluasi 1 Butir Soal secara Proporsional Berbobot Standar AKM
   */
  static evaluateSingleQuestion(
    rule: CbtScoringRuleItem,
    rawStudentAnswer: unknown,
    manualScoreOverride?: number | null
  ): CbtQuestionEvaluationResult {
    const jenis = normalizeJenisSoal(rule.jenis_soal);
    const bobotMax = Number(rule.bobot) > 0 ? Number(rule.bobot) : 1;
    const rawStr = String(rawStudentAnswer ?? '').trim();
    const isFilled = rawStr.length > 0;

    if (jenis === 'URAIAN') {
      const hasManual =
        manualScoreOverride !== undefined &&
        manualScoreOverride !== null &&
        Number.isFinite(Number(manualScoreOverride));
      const clampedManual = hasManual
        ? round2(Math.min(bobotMax, Math.max(0, Number(manualScoreOverride))))
        : null;
      const ratio = clampedManual !== null && bobotMax > 0 ? round4(clampedManual / bobotMax) : 0;

      return {
        jenis_soal: 'URAIAN',
        is_filled: isFilled,
        is_benar: ratio >= 0.9999,
        is_parsial: ratio > 0 && ratio < 0.9999,
        rasio_skor: ratio,
        bobot_maksimal: bobotMax,
        skor_diperoleh: clampedManual ?? 0,
        perlu_koreksi_manual: isFilled && clampedManual === null,
        skor_manual: clampedManual,
        kunci_jawaban: rule.kunci_jawaban || '',
      };
    }

    if (!isFilled) {
      return {
        jenis_soal: jenis,
        is_filled: false,
        is_benar: false,
        is_parsial: false,
        rasio_skor: 0,
        bobot_maksimal: bobotMax,
        skor_diperoleh: 0,
        perlu_koreksi_manual: false,
        skor_manual: null,
        kunci_jawaban: rule.kunci_jawaban || '',
      };
    }

    let ratio = 0;

    if (jenis === 'PG') {
      const key = String(rule.kunci_jawaban || '').trim().toUpperCase();
      const ans = rawStr.toUpperCase();
      ratio = key && ans === key ? 1 : 0;
    } else if (jenis === 'PG_KOMPLEKS') {
      const keyCodes = new Set(parseMultiChoiceCodes(rule.kunci_jawaban));
      const ansCodes = parseMultiChoiceCodes(rawStr);
      const totalOpts = Array.isArray(rule.opsi_jawaban_json)
        ? Math.max(rule.opsi_jawaban_json.length, keyCodes.size + 1)
        : Math.max(5, keyCodes.size + 1);

      if (keyCodes.size > 0 && ansCodes.length > 0) {
        let correctPicked = 0;
        let wrongPicked = 0;
        for (const c of ansCodes) {
          if (keyCodes.has(c)) correctPicked += 1;
          else wrongPicked += 1;
        }
        const wrongPool = Math.max(1, totalOpts - keyCodes.size);
        const rawRatio = correctPicked / keyCodes.size - wrongPicked / wrongPool;
        ratio = Math.max(0, Math.min(1, round4(rawRatio)));
      }
    } else if (jenis === 'BENAR_SALAH' || jenis === 'MENJODOHKAN') {
      const keyMap = parseKeyValueAnswerMap(rule.kunci_jawaban);
      const ansMap = parseKeyValueAnswerMap(rawStr);
      if (keyMap.size > 0) {
        let matched = 0;
        for (const [k, expectedVal] of keyMap.entries()) {
          if (ansMap.get(k) === expectedVal) {
            matched += 1;
          }
        }
        ratio = round4(matched / keyMap.size);
      }
    } else if (jenis === 'ISIAN_SINGKAT') {
      const cfg =
        rule.opsi_jawaban_json && typeof rule.opsi_jawaban_json === 'object' && !Array.isArray(rule.opsi_jawaban_json)
          ? (rule.opsi_jawaban_json as CbtTextConfigPayload)
          : {};
      const caseSensitive = Boolean(cfg.case_sensitive);
      const variants = String(rule.kunci_jawaban || '')
        .split('|')
        .map((v) => v.trim())
        .filter(Boolean);

      const normStudent = normalizeShortText(rawStr, caseSensitive);
      const numStudent = tryParseNumericEquivalent(rawStr);

      const matched = variants.some((v) => {
        if (normalizeShortText(v, caseSensitive) === normStudent) return true;
        if (numStudent !== null) {
          const numKey = tryParseNumericEquivalent(v);
          if (numKey !== null && Math.abs(numKey - numStudent) < 1e-9) return true;
        }
        return false;
      });

      ratio = matched ? 1 : 0;
    }

    // Jika guru pernah melakukan override skor manual pada butir ini, hormati dalam batas 0..bobotMax
    if (
      manualScoreOverride !== undefined &&
      manualScoreOverride !== null &&
      Number.isFinite(Number(manualScoreOverride))
    ) {
      const clamped = round2(Math.min(bobotMax, Math.max(0, Number(manualScoreOverride))));
      const overrideRatio = bobotMax > 0 ? round4(clamped / bobotMax) : 0;
      return {
        jenis_soal: jenis,
        is_filled: true,
        is_benar: overrideRatio >= 0.9999,
        is_parsial: overrideRatio > 0 && overrideRatio < 0.9999,
        rasio_skor: overrideRatio,
        bobot_maksimal: bobotMax,
        skor_diperoleh: clamped,
        perlu_koreksi_manual: false,
        skor_manual: clamped,
        kunci_jawaban: rule.kunci_jawaban || '',
      };
    }

    const skorDiperoleh = round2(ratio * bobotMax);
    return {
      jenis_soal: jenis,
      is_filled: true,
      is_benar: ratio >= 0.9999,
      is_parsial: ratio > 0 && ratio < 0.9999,
      rasio_skor: ratio,
      bobot_maksimal: bobotMax,
      skor_diperoleh: skorDiperoleh,
      perlu_koreksi_manual: false,
      skor_manual: null,
      kunci_jawaban: rule.kunci_jawaban || '',
    };
  }

  /**
   * Evaluasi Lembar Jawaban Penuh Peserta Ujian (SSOT untuk submitFinal & koreksi esai guru)
   */
  static evaluateSubmission(
    rulesMap: Map<string, CbtScoringRuleItem>,
    rawAnswers: any[],
    fallbackTotalQuestions?: number
  ): {
    enrichedAnswers: any[];
    jumlah_benar: number;
    jumlah_parsial: number;
    jumlah_salah: number;
    bobot_diperoleh: number;
    bobot_total: number;
    raw_score: number;
    has_essay: boolean;
    essay_total: number;
    essay_graded: number;
    pending_essay_count: number;
  } {
    let bobotTotal = 0;
    let essayTotal = 0;
    for (const r of rulesMap.values()) {
      const b = Number(r.bobot) > 0 ? Number(r.bobot) : 1;
      bobotTotal += b;
      if (normalizeJenisSoal(r.jenis_soal) === 'URAIAN') {
        essayTotal += 1;
      }
    }

    if (bobotTotal <= 0) {
      bobotTotal = Math.max(1, fallbackTotalQuestions || rawAnswers.length || 1);
    }

    let jumlahBenar = 0;
    let jumlahParsial = 0;
    let jumlahSalah = 0;
    let bobotDiperoleh = 0;
    let essayGraded = 0;
    let pendingEssayCount = 0;

    const seenSoalIds = new Set<string>();
    const enrichedAnswers = (Array.isArray(rawAnswers) ? rawAnswers : []).map((jwb) => {
      const soalId = String(jwb?.soal_id || '');
      if (soalId) seenSoalIds.add(soalId);
      const rule = rulesMap.get(soalId);

      if (!rule) {
        jumlahSalah += 1;
        return {
          ...jwb,
          is_benar: false,
          skor_diperoleh: 0,
        };
      }

      const existingManual =
        jwb?.skor_manual !== undefined && jwb?.skor_manual !== null ? Number(jwb.skor_manual) : null;
      const ev = CbtScoringEngine.evaluateSingleQuestion(rule, jwb?.jawaban_siswa, existingManual);

      bobotDiperoleh += ev.skor_diperoleh;

      if (ev.jenis_soal === 'URAIAN') {
        if (ev.skor_manual !== null) {
          essayGraded += 1;
          if (ev.is_benar) jumlahBenar += 1;
          else if (ev.is_parsial) jumlahParsial += 1;
          else jumlahSalah += 1;
        } else if (ev.is_filled) {
          pendingEssayCount += 1;
        } else {
          jumlahSalah += 1;
        }
      } else {
        if (ev.is_benar) jumlahBenar += 1;
        else if (ev.is_parsial) jumlahParsial += 1;
        else jumlahSalah += 1;
      }

      return {
        ...jwb,
        jenis_soal: ev.jenis_soal,
        kunci_jawaban: ev.jenis_soal === 'URAIAN' ? undefined : ev.kunci_jawaban || undefined,
        is_benar: ev.is_benar,
        is_parsial: ev.is_parsial,
        rasio_skor: ev.rasio_skor,
        bobot_soal: ev.bobot_maksimal,
        skor_diperoleh: ev.skor_diperoleh,
        perlu_koreksi_manual: ev.perlu_koreksi_manual,
        ...(ev.skor_manual !== null ? { skor_manual: ev.skor_manual } : {}),
      };
    });

    const rawScore = round2((bobotDiperoleh / bobotTotal) * 100);

    return {
      enrichedAnswers,
      jumlah_benar: jumlahBenar,
      jumlah_parsial: jumlahParsial,
      jumlah_salah: jumlahSalah,
      bobot_diperoleh: round2(bobotDiperoleh),
      bobot_total: round2(bobotTotal),
      raw_score: rawScore,
      has_essay: essayTotal > 0,
      essay_total: essayTotal,
      essay_graded: essayGraded,
      pending_essay_count: pendingEssayCount,
    };
  }
}
