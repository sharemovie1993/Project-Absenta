import type {
  CbtBenarSalahPayload,
  CbtBenarSalahPernyataan,
  CbtJenisSoal,
  CbtMenjodohkanNode,
  CbtMenjodohkanPayload,
  CbtSoal,
  CbtSoalOpsiPayload,
  CbtTextConfigPayload,
  OpsiJawaban,
} from '@/types/cbt.types';

export interface CbtJenisSoalMeta {
  value: CbtJenisSoal;
  label: string;
  shortBadge: string;
  badgeClass: string;
  examInstruction: string;
  supportsKeyboardAE: boolean;
}

export const CBT_JENIS_SOAL_LIST: CbtJenisSoalMeta[] = [
  {
    value: 'PG',
    label: 'Pilihan Ganda (1 Jawaban Benar)',
    shortBadge: 'PG',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    examInstruction: 'PILIH SATU JAWABAN PALING TEPAT:',
    supportsKeyboardAE: true,
  },
  {
    value: 'PG_KOMPLEKS',
    label: 'Pilihan Ganda Kompleks (Multi-Jawaban / AKM)',
    shortBadge: 'PG Kompleks',
    badgeClass:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
    examInstruction: 'PILIH LEBIH DARI SATU JAWABAN YANG BENAR:',
    supportsKeyboardAE: false,
  },
  {
    value: 'BENAR_SALAH',
    label: 'Benar / Salah (Tabel Pernyataan AKM)',
    shortBadge: 'Benar / Salah',
    badgeClass:
      'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
    examInstruction: 'TENTUKAN PILIHAN PADA SETIAP BARIS PERNYATAAN:',
    supportsKeyboardAE: false,
  },
  {
    value: 'MENJODOHKAN',
    label: 'Menjodohkan (Premis ↔ Pasangan)',
    shortBadge: 'Menjodohkan',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    examInstruction: 'PASANGKAN SETIAP PREMIS KIRI DENGAN JAWABAN KANAN:',
    supportsKeyboardAE: false,
  },
  {
    value: 'ISIAN_SINGKAT',
    label: 'Isian Singkat (Koreksi Otomatis)',
    shortBadge: 'Isian Singkat',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    examInstruction: 'KETIK JAWABAN SINGKAT DAN TEPAT:',
    supportsKeyboardAE: false,
  },
  {
    value: 'URAIAN',
    label: 'Uraian / Esai (Koreksi Guru)',
    shortBadge: 'Uraian / Esai',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    examInstruction: 'TULISKAN JAWABAN URAIAN SECARA JELAS DAN TERSTRUKTUR:',
    supportsKeyboardAE: false,
  },
];

export function getCbtJenisSoalMeta(jenis?: string | null): CbtJenisSoalMeta {
  const upper = String(jenis || 'PG').trim().toUpperCase();
  return CBT_JENIS_SOAL_LIST.find((m) => m.value === upper) || CBT_JENIS_SOAL_LIST[0];
}

export function normalizeChoiceOptions(raw?: CbtSoalOpsiPayload | null): OpsiJawaban[] {
  if (Array.isArray(raw)) {
    return raw;
  }
  return [];
}

export function normalizeBenarSalahPayload(raw?: CbtSoalOpsiPayload | null): CbtBenarSalahPayload {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'pernyataan' in raw) {
    const src = raw as CbtBenarSalahPayload;
    const pernyataan: CbtBenarSalahPernyataan[] = Array.isArray(src.pernyataan)
      ? src.pernyataan?.map((p, i) => ({
          kode: p.kode || `P${i + 1}`,
          teks: p.teks || '',
          gambar_url: p.gambar_url || null,
        })) || []
      : [];
    return {
      label_benar: src.label_benar || 'Benar',
      label_salah: src.label_salah || 'Salah',
      pernyataan,
    };
  }
  return {
    label_benar: 'Benar',
    label_salah: 'Salah',
    pernyataan: [
      { kode: 'P1', teks: '', gambar_url: null },
      { kode: 'P2', teks: '', gambar_url: null },
    ],
  };
}

export function normalizeMenjodohkanPayload(raw?: CbtSoalOpsiPayload | null): CbtMenjodohkanPayload {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'premis' in raw) {
    const src = raw as CbtMenjodohkanPayload;
    const premis: CbtMenjodohkanNode[] = Array.isArray(src.premis)
      ? src.premis?.map((p, i) => ({
          kode: p.kode || `L${i + 1}`,
          teks: p.teks || '',
          gambar_url: p.gambar_url || null,
        })) || []
      : [];
    const pasangan: CbtMenjodohkanNode[] = Array.isArray(src.pasangan)
      ? src.pasangan?.map((r, i) => ({
          kode: r.kode || `R${i + 1}`,
          teks: r.teks || '',
          gambar_url: r.gambar_url || null,
        })) || []
      : [];
    return { premis, pasangan };
  }
  return {
    premis: [
      { kode: 'L1', teks: '', gambar_url: null },
      { kode: 'L2', teks: '', gambar_url: null },
    ],
    pasangan: [
      { kode: 'R1', teks: '', gambar_url: null },
      { kode: 'R2', teks: '', gambar_url: null },
      { kode: 'R3', teks: '', gambar_url: null },
    ],
  };
}

export function normalizeTextConfigPayload(raw?: CbtSoalOpsiPayload | null): CbtTextConfigPayload {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const src = raw as CbtTextConfigPayload;
    return {
      placeholder: src.placeholder || null,
      case_sensitive: Boolean(src.case_sensitive),
      max_chars: Number(src.max_chars) > 0 ? Number(src.max_chars) : 4000,
    };
  }
  return {
    placeholder: null,
    case_sensitive: false,
    max_chars: 4000,
  };
}

export function parseCbtMultiCodes(raw?: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      String(raw)
        .split(/[,;|+\s]+/)
        ?.map((s) => s.trim().toUpperCase())
        .filter(Boolean) || []
    )
  ).sort();
}

export function serializeCbtMultiCodes(codes: string[]): string {
  const unique = Array.from(
    new Set(codes?.map((c) => c.trim().toUpperCase()).filter(Boolean) || [])
  ).sort();
  return unique.join(',');
}

export function parseCbtKeyValueMap(raw?: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  const tokens = String(raw).split(/[,;\n]+/);
  for (const tok of tokens) {
    const idx = tok.indexOf(':');
    if (idx <= 0) continue;
    const k = tok.slice(0, idx).trim().toUpperCase();
    const v = tok.slice(idx + 1).trim().toUpperCase();
    if (k && v) out[k] = v;
  }
  return out;
}

export function serializeCbtKeyValueMap(
  map: Record<string, string>,
  orderedKeys?: string[]
): string {
  const keys = orderedKeys && orderedKeys.length > 0 ? orderedKeys : Object.keys(map);
  const pairs: string[] = [];
  for (const k of keys) {
    const cleanK = k.trim().toUpperCase();
    const val = (map[cleanK] || '').trim().toUpperCase();
    if (cleanK && val) {
      pairs.push(`${cleanK}:${val}`);
    }
  }
  return pairs.join(',');
}

export function extractPreloadImagesFromPayload(payload?: CbtSoalOpsiPayload | null): string[] {
  const urls: string[] = [];
  if (!payload) return urls;
  if (Array.isArray(payload)) {
    payload.forEach((opt) => {
      if (opt?.gambar_url) urls.push(opt.gambar_url);
    });
    return urls;
  }
  if ('pernyataan' in payload && Array.isArray(payload.pernyataan)) {
    payload.pernyataan.forEach((p) => {
      if (p?.gambar_url) urls.push(p.gambar_url);
    });
  }
  if ('premis' in payload && Array.isArray(payload.premis)) {
    payload.premis.forEach((p) => {
      if (p?.gambar_url) urls.push(p.gambar_url);
    });
    payload.pasangan?.forEach((r) => {
      if (r?.gambar_url) urls.push(r.gambar_url);
    });
  }
  return urls;
}

/**
 * Label ringkas di sudut tombol nomor soal (Navigasi Nomor Soal Siswa)
 */
export function formatStudentNavAnswerBadge(soal: CbtSoal, jawaban?: string | null): string {
  const raw = String(jawaban || '').trim();
  if (!raw) return '';
  const jenis = getCbtJenisSoalMeta(soal.jenis_soal).value;

  if (jenis === 'PG') {
    const opts = normalizeChoiceOptions(soal.opsi_jawaban_json);
    const idx = opts.findIndex((o) => o.kode === raw);
    return idx !== -1 ? String.fromCharCode(65 + idx) : raw.slice(0, 2);
  }
  if (jenis === 'PG_KOMPLEKS') {
    const codes = parseCbtMultiCodes(raw);
    const opts = normalizeChoiceOptions(soal.opsi_jawaban_json);
    const mapped =
      codes?.map((c) => {
        const idx = opts.findIndex((o) => o.kode === c);
        return idx !== -1 ? String.fromCharCode(65 + idx) : c;
      }) || [];
    const joined = mapped.join('');
    return joined.length > 3 ? `${mapped.length}✓` : joined;
  }
  if (jenis === 'BENAR_SALAH' || jenis === 'MENJODOHKAN') {
    const map = parseCbtKeyValueMap(raw);
    const count = Object.keys(map).length;
    return count > 0 ? `${count}✓` : '✓';
  }
  return '✓';
}

/**
 * Ringkasan Kunci Jawaban untuk tombol "Intip Kunci" & header kartu guru
 */
export function formatTeacherKeySummary(soal: Pick<CbtSoal, 'jenis_soal' | 'kunci_jawaban'>): string {
  const jenis = getCbtJenisSoalMeta(soal.jenis_soal).value;
  const raw = String(soal.kunci_jawaban || '').trim();
  if (jenis === 'URAIAN') return 'Rubrik Esai';
  if (!raw) return '-';
  if (raw.length > 28) return `${raw.slice(0, 28)}…`;
  return raw;
}
