import type React from 'react';
import type {
  SaranFieldType,
  SaranFormField,
  SaranFormOptionItem,
  SaranJawabanValue,
} from '@/api/saran.api';
import { extractDragDropPayload } from '@/components/cbt/bank-soal/cbtTextDragDropHelper';

export { extractDragDropPayload };

export const SARAN_OPTION_CODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

export const SARAN_CHOICE_TYPES: ReadonlySet<SaranFieldType> = new Set<SaranFieldType>([
  'RADIO',
  'CHECKBOX',
  'SELECT',
]);

export const SARAN_FIELD_TYPE_OPTIONS: Array<{
  value: SaranFieldType;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    value: 'RADIO',
    label: 'Pilihan Ganda Kartu (A, B, C, D...)',
    shortLabel: 'Pilihan Ganda',
    hint: 'Responden memilih 1 kartu opsi ala CBT (mendukung gambar per opsi).',
  },
  {
    value: 'CHECKBOX',
    label: 'Kotak Centang / Multi-Pilihan',
    shortLabel: 'Multi-Pilihan',
    hint: 'Responden dapat mencentang lebih dari 1 opsi sekaligus.',
  },
  {
    value: 'RATING',
    label: 'Skala Rating / Likert (1–5)',
    shortLabel: 'Skala 1–5',
    hint: 'Skor bintang/angka 1–5 dengan label ujung kustom (otomatis dihitung indeks PKKS).',
  },
  {
    value: 'SELECT',
    label: 'Dropdown Pilihan',
    shortLabel: 'Dropdown',
    hint: 'Daftar pilihan ringkas dalam menu tarik-turun.',
  },
  {
    value: 'TEXT',
    label: 'Jawaban Singkat',
    shortLabel: 'Teks Singkat',
    hint: 'Isian teks satu baris.',
  },
  {
    value: 'TEXTAREA',
    label: 'Paragraf / Uraian Refleksi',
    shortLabel: 'Uraian',
    hint: 'Isian uraian multi-baris untuk refleksi atau saran mendalam.',
  },
  {
    value: 'NUMBER',
    label: 'Angka / Numerik',
    shortLabel: 'Angka',
    hint: 'Isian khusus nilai angka.',
  },
];

export function getSaranFieldTypeLabel(type: SaranFieldType): string {
  return SARAN_FIELD_TYPE_OPTIONS.find((t) => t.value === type)?.shortLabel || type;
}

export function resolveSaranOptionValue(opt: SaranFormOptionItem): string {
  return (opt.teks || '').trim() || `Opsi ${opt.kode}`;
}

export function normalizeFieldOptionItems(field: SaranFormField): SaranFormOptionItem[] {
  if (Array.isArray(field.option_items) && field.option_items.length > 0) {
    return field.option_items?.map((item, idx) => ({
      kode: SARAN_OPTION_CODES[idx] || String(idx + 1),
      teks: item.teks || '',
      gambar_url: item.gambar_url || null,
    })) || [];
  }
  if (Array.isArray(field.options) && field.options.length > 0) {
    return field.options.slice(0, 10)?.map((teks, idx) => ({
      kode: SARAN_OPTION_CODES[idx] || String(idx + 1),
      teks: String(teks || ''),
      gambar_url: null,
    })) || [];
  }
  return [
    { kode: 'A', teks: '', gambar_url: null },
    { kode: 'B', teks: '', gambar_url: null },
    { kode: 'C', teks: '', gambar_url: null },
    { kode: 'D', teks: '', gambar_url: null },
  ];
}

export function reindexOptionItems(items: SaranFormOptionItem[]): SaranFormOptionItem[] {
  return items.slice(0, 10)?.map((it, idx) => ({
    kode: SARAN_OPTION_CODES[idx] || String(idx + 1),
    teks: it.teks || '',
    gambar_url: it.gambar_url || null,
  })) || [];
}

export function generateUniqueFieldKey(label: string, existingKeys: string[], fallbackIndex: number): string {
  const base =
    (label || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || `pertanyaan_${fallbackIndex + 1}`;
  let candidate = base;
  let seq = 2;
  while (existingKeys.includes(candidate)) {
    candidate = `${base}_${seq}`;
    seq += 1;
  }
  return candidate;
}

export function formatSaranJawabanValue(val: SaranJawabanValue | undefined | null): string {
  if (val === undefined || val === null) return '-';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '-';
  const s = String(val).trim();
  return s || '-';
}

/**
 * Gaya badge huruf opsi (A–J) ala CBT Ruang Ujian
 */
export function getSaranOptionBadgeStyle(kode: string, isSelected: boolean): string {
  if (isSelected) {
    return 'bg-indigo-600 text-white border-indigo-600 shadow-xs font-black';
  }
  const k = (kode || '').toUpperCase().trim();
  if (k === 'A' || k === 'F') {
    return 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 font-black';
  }
  if (k === 'B' || k === 'G') {
    return 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 font-black';
  }
  if (k === 'C' || k === 'H') {
    return 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 font-black';
  }
  if (k === 'D' || k === 'I') {
    return 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-700 font-black';
  }
  if (k === 'E' || k === 'J') {
    return 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700 font-black';
  }
  return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 font-bold';
}

/**
 * Gaya kartu pilihan opsi (A–J) ala CBT Anti-Jenuh
 */
export function getSaranOptionCardStyle(kode: string, isSelected: boolean): string {
  if (isSelected) {
    return 'border-2 border-indigo-600 bg-gradient-to-r from-indigo-50 via-indigo-50/80 to-blue-50/70 dark:from-indigo-950/70 dark:via-indigo-950/50 dark:to-blue-950/40 text-indigo-950 dark:text-white shadow-xs ring-2 ring-indigo-500/20';
  }
  const k = (kode || '').toUpperCase().trim();
  if (k === 'A' || k === 'F') {
    return 'border border-blue-200/90 dark:border-blue-900/60 bg-gradient-to-r from-blue-50/50 via-white to-blue-50/15 dark:from-slate-900 dark:via-slate-900/80 dark:to-blue-950/20 hover:border-blue-400 text-slate-800 dark:text-slate-200';
  }
  if (k === 'B' || k === 'G') {
    return 'border border-emerald-200/90 dark:border-emerald-900/60 bg-gradient-to-r from-emerald-50/50 via-white to-emerald-50/15 dark:from-slate-900 dark:via-slate-900/80 dark:to-emerald-950/20 hover:border-emerald-400 text-slate-800 dark:text-slate-200';
  }
  if (k === 'C' || k === 'H') {
    return 'border border-amber-200/90 dark:border-amber-900/60 bg-gradient-to-r from-amber-50/50 via-white to-amber-50/15 dark:from-slate-900 dark:via-slate-900/80 dark:to-amber-950/20 hover:border-amber-400 text-slate-800 dark:text-slate-200';
  }
  if (k === 'D' || k === 'I') {
    return 'border border-purple-200/90 dark:border-purple-900/60 bg-gradient-to-r from-purple-50/50 via-white to-purple-50/15 dark:from-slate-900 dark:via-slate-900/80 dark:to-purple-950/20 hover:border-purple-400 text-slate-800 dark:text-slate-200';
  }
  if (k === 'E' || k === 'J') {
    return 'border border-rose-200/90 dark:border-rose-900/60 bg-gradient-to-r from-rose-50/50 via-white to-rose-50/15 dark:from-slate-900 dark:via-slate-900/80 dark:to-rose-950/20 hover:border-rose-400 text-slate-800 dark:text-slate-200';
  }
  return 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200';
}

export interface ParsedSaranQuestionResult {
  hasOptions: boolean;
  question: string;
  options: SaranFormOptionItem[];
}

/**
 * Smart Paste & Drag-Drop Parser ala CBT untuk Pertanyaan Kuesioner/Saran (mendukung opsi A–J)
 */
export function parseSaranQuestionText(rawText: string): ParsedSaranQuestionResult | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleanInput = rawText.trim();
  if (!cleanInput) return null;

  const lines = cleanInput
    .split(/\r?\n/)
    ?.map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^(?:kunci|kunci\s*jawaban|jawaban|answer|pembahasan)\s*[:=-]/i.test(l)) || [];

  if (lines.length === 0) return null;

  const optionPrefixRegex = /^(?:\*?\s*)(?:[A-Ja-j][.)\]:-]\s+|\([A-Ja-j]\)\s+|\[[A-Ja-j]\]\s+|[•●▪◦-]\s+)/;
  const firstOptionIdx = lines.findIndex((l) => optionPrefixRegex.test(l));

  if (firstOptionIdx > 0) {
    const questionPart = lines
      .slice(0, firstOptionIdx)
      .join('\n')
      .replace(/^(?:pertanyaan\s*(?:no\.?)?\s*\d+[:.-]?|soal\s*(?:no\.?)?\s*\d+[:.-]?|\d+[.)\]:-]\s+)/i, '')
      .trim();

    const optionLines = lines.slice(firstOptionIdx, firstOptionIdx + 10);
    const options: SaranFormOptionItem[] = optionLines?.map((line, idx) => ({
      kode: SARAN_OPTION_CODES[idx] || String(idx + 1),
      teks: line
        .replace(/^\*\s*/, '')
        .replace(/\s*\*$/, '')
        .replace(/^(?:[A-Ja-j][.)\]:-]\s+|\([A-Ja-j]\)\s+|\[[A-Ja-j]\]\s+|[•●▪◦-]\s+)/, '')
        .trim(),
      gambar_url: null,
    })) || [];

    if (options.filter((o) => o.teks.length > 0).length >= 2) {
      return {
        hasOptions: true,
        question: questionPart,
        options,
      };
    }
  }

  // Inline options: "Pertanyaan? A. Sangat Setuju B. Setuju C. Kurang Setuju"
  const inlineOptionMatch = cleanInput.match(/\b([A-Ja-j])[.)\]:-]\s+([^A-Ja-j[\]()]+)/g);
  if (inlineOptionMatch && inlineOptionMatch.length >= 2) {
    const firstMatch = cleanInput.search(/\b[Aa][.)\]:-]\s+/);
    if (firstMatch > 0) {
      const questionPart = cleanInput
        .slice(0, firstMatch)
        .trim()
        .replace(/^(?:pertanyaan\s*(?:no\.?)?\s*\d+[:.-]?|soal\s*(?:no\.?)?\s*\d+[:.-]?|\d+[.)\]:-]\s+)/i, '');
      const options: SaranFormOptionItem[] = inlineOptionMatch.slice(0, 10)?.map((item, idx) => ({
        kode: SARAN_OPTION_CODES[idx] || String(idx + 1),
        teks: item.replace(/^[A-Ja-j][.)\]:-]\s+/, '').trim(),
        gambar_url: null,
      })) || [];

      return {
        hasOptions: true,
        question: questionPart,
        options,
      };
    }
  }

  return {
    hasOptions: false,
    question: cleanInput
      .replace(/^(?:pertanyaan\s*(?:no\.?)?\s*\d+[:.-]?|soal\s*(?:no\.?)?\s*\d+[:.-]?|\d+[.)\]:-]\s+)/i, '')
      .trim(),
    options: [],
  };
}

/**
 * Distribusi multi-baris saat paste/drop pada input opsi (A, B, C...)
 */
export function parseSaranOptionLines(rawText: string): string[] {
  if (!rawText) return [];
  let lines = rawText
    .split(/\r?\n/)
    ?.map((l) => l.trim())
    .filter(Boolean) || [];

  if (lines.length === 1 && /\b[A-Ja-j][.)]\s+.+\s+[B-Jb-j][.)]\s+/.test(lines[0])) {
    lines = lines[0]
      .split(/(?=\b[A-Ja-j][.)]\s+)/)
      ?.map((s) => s.trim())
      .filter(Boolean) || [];
  }

  return lines
    ?.map((line) =>
      line
        .replace(/^(?:[A-Ja-j][.)\]:-]\s+|\([A-Ja-j0-9]+\)\s+|\d+[.)\]:-]\s+|[•●▪◦*-]\s+)/, '')
        .trim()
    )
    .filter(Boolean) || [];
}

/**
 * Ekstrak file gambar dari event Paste (Ctrl+V screenshot)
 */
export function extractClipboardImageFile(e: React.ClipboardEvent): File | null {
  const items = Array.from(e.clipboardData?.items || []);
  const imgItem = items.find((it) => it.type.startsWith('image/'));
  if (!imgItem) return null;
  return imgItem.getAsFile();
}
