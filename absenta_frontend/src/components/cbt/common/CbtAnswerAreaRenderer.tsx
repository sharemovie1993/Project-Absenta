import React, { useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Link2, X } from 'lucide-react';
import type { CbtSoal } from '@/types/cbt.types';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import {
  CbtOptionsRenderer,
  getOptionBadgeColor,
  getOptionCardStyle,
} from './CbtOptionsRenderer';
import {
  getCbtJenisSoalMeta,
  normalizeBenarSalahPayload,
  normalizeChoiceOptions,
  normalizeMenjodohkanPayload,
  normalizeTextConfigPayload,
  parseCbtKeyValueMap,
  parseCbtMultiCodes,
  serializeCbtKeyValueMap,
  serializeCbtMultiCodes,
} from './cbtQuestionTypeHelper';

export interface CbtAnswerAreaRendererProps {
  soal: CbtSoal;
  modeContext: 'preview' | 'exam';
  selectedAnswer?: string | null;
  onChangeAnswer?: (nextAnswer: string) => void;
  showKeyInExam?: boolean;
  readOnly?: boolean;
  className?: string;
}

const PAIR_BADGE_COLORS = [
  'bg-indigo-600 text-white border-indigo-600',
  'bg-emerald-600 text-white border-emerald-600',
  'bg-amber-500 text-white border-amber-500',
  'bg-purple-600 text-white border-purple-600',
  'bg-rose-600 text-white border-rose-600',
  'bg-sky-600 text-white border-sky-600',
];

export const CbtAnswerAreaRenderer: React.FC<CbtAnswerAreaRendererProps> = React.memo(
  ({
    soal,
    modeContext,
    selectedAnswer = '',
    onChangeAnswer,
    showKeyInExam = false,
    readOnly = false,
    className,
  }) => {
    const jenis = getCbtJenisSoalMeta(soal.jenis_soal).value;
    const isExam = modeContext === 'exam';
    const [activePremisCode, setActivePremisCode] = useState<string | null>(null);

    // ── 1. PILIHAN GANDA TUNGGAL (PG) ──
    if (jenis === 'PG') {
      const options = normalizeChoiceOptions(soal.opsi_jawaban_json);
      return (
        <CbtOptionsRenderer
          options={options}
          kunciJawaban={!isExam || showKeyInExam ? soal.kunci_jawaban : undefined}
          selectedAnswer={selectedAnswer}
          onSelectAnswer={(kode) => onChangeAnswer?.(kode)}
          modeContext={modeContext}
          readOnly={readOnly}
          className={className}
        />
      );
    }

    // ── 2. PILIHAN GANDA KOMPLEKS (MULTI-JAWABAN / AKM) ──
    if (jenis === 'PG_KOMPLEKS') {
      const options = normalizeChoiceOptions(soal.opsi_jawaban_json);
      const selectedCodes = parseCbtMultiCodes(selectedAnswer);
      const keyCodes = new Set(parseCbtMultiCodes(soal.kunci_jawaban));

      const toggleCode = (kode: string) => {
        if (readOnly) return;
        const exists = selectedCodes.includes(kode);
        const next = exists
          ? selectedCodes.filter((c) => c !== kode)
          : [...selectedCodes, kode];
        onChangeAnswer?.(serializeCbtMultiCodes(next));
      };

      return (
        <div className={cn('grid grid-cols-1 gap-2', className)}>
          {options?.map((opt, index) => {
            const displayLabel = isExam ? String.fromCharCode(65 + index) : opt.kode;
            const isSelected = selectedCodes.includes(opt.kode);
            const isKey = (!isExam || showKeyInExam) && keyCodes.has(opt.kode);

            if (!isExam) {
              return (
                <div
                  key={opt.kode}
                  className={cn(
                    'p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 transition-all min-w-0 shadow-2xs',
                    isKey
                      ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 ring-1 ring-emerald-500/30'
                      : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900'
                  )}
                >
                  <div
                    className={cn(
                      'w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black shrink-0 mt-0.5 border',
                      getOptionBadgeColor(opt.kode, isKey, false, false)
                    )}
                  >
                    {isKey ? <Check size={12} className="stroke-[3]" /> : opt.kode}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    {(opt.teks?.trim() || !opt.gambar_url) && (
                      <p
                        className={cn(
                          'text-xs leading-relaxed break-words whitespace-normal',
                          isKey
                            ? 'text-emerald-950 dark:text-emerald-200 font-bold'
                            : 'text-slate-800 dark:text-slate-200 font-medium'
                        )}
                      >
                        {opt.teks || '-'}
                      </p>
                    )}
                    {opt.gambar_url && (
                      <img
                        src={resolveProfilePhotoUrl(opt.gambar_url)}
                        alt={`Opsi ${opt.kode}`}
                        className="max-h-24 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
                      />
                    )}
                  </div>
                  {isKey && (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-1.5 py-0.5 rounded-md flex items-center gap-0.5 shrink-0">
                      <CheckCircle2 size={11} /> Kunci
                    </span>
                  )}
                </div>
              );
            }

            return (
              <div
                key={opt.kode}
                onClick={() => toggleCode(opt.kode)}
                className={cn(
                  'p-3 sm:p-4 rounded-xl border flex items-start gap-3 transition-all duration-150 select-none min-w-0 shadow-2xs',
                  !readOnly && 'cursor-pointer active:scale-[0.99]',
                  getOptionCardStyle(displayLabel, isSelected)
                )}
              >
                <div
                  className={cn(
                    'w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center font-black text-sm shrink-0 transition-colors mt-0.5 border',
                    getOptionBadgeColor(displayLabel, false, isSelected, true)
                  )}
                >
                  {isSelected ? <Check size={16} className="stroke-[3]" /> : displayLabel}
                </div>
                <div className="flex-1 min-w-0 space-y-2 pt-0.5">
                  {(opt.teks?.trim() || !opt.gambar_url) && (
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed break-words whitespace-normal">
                      {opt.teks || '-'}
                    </p>
                  )}
                  {opt.gambar_url && (
                    <img
                      src={resolveProfilePhotoUrl(opt.gambar_url)}
                      alt={`Opsi ${displayLabel}`}
                      decoding="async"
                      className="max-h-36 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
                    />
                  )}
                </div>
                {isKey && (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md shrink-0">
                    Kunci
                  </span>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    // ── 3. BENAR / SALAH (TABEL PERNYATAAN AKM) ──
    if (jenis === 'BENAR_SALAH') {
      const bsPayload = normalizeBenarSalahPayload(soal.opsi_jawaban_json);
      const studentMap = parseCbtKeyValueMap(selectedAnswer);
      const keyMap = parseCbtKeyValueMap(soal.kunci_jawaban);
      const orderedCodes = bsPayload.pernyataan?.map((p) => p.kode) || [];

      const selectRowVal = (pKode: string, val: 'B' | 'S') => {
        if (readOnly || !isExam) return;
        const nextMap = { ...studentMap, [pKode]: val };
        onChangeAnswer?.(serializeCbtKeyValueMap(nextMap, orderedCodes));
      };

      return (
        <div
          className={cn(
            'rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 shadow-2xs',
            className
          )}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 sm:px-4">Pernyataan</th>
                  <th className="py-2.5 px-3 w-24 sm:w-28 text-center text-emerald-700 dark:text-emerald-300">
                    {bsPayload.label_benar}
                  </th>
                  <th className="py-2.5 px-3 w-24 sm:w-28 text-center text-rose-700 dark:text-rose-300">
                    {bsPayload.label_salah}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {bsPayload.pernyataan?.map((p, idx) => {
                  const chosen = isExam ? studentMap[p.kode] : keyMap[p.kode];
                  const keyHint = showKeyInExam ? keyMap[p.kode] : undefined;
                  return (
                    <tr
                      key={p.kode}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-3 sm:px-4 align-middle">
                        <div className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div className="space-y-1.5 min-w-0">
                            <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 leading-relaxed break-words whitespace-normal">
                              {p.teks || '-'}
                            </p>
                            {p.gambar_url && (
                              <img
                                src={resolveProfilePhotoUrl(p.gambar_url)}
                                alt={`Pernyataan ${idx + 1}`}
                                className="max-h-28 object-contain rounded-lg border border-slate-200 bg-white p-1"
                              />
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center align-middle">
                        <button
                          type="button"
                          disabled={!isExam || readOnly}
                          onClick={() => selectRowVal(p.kode, 'B')}
                          className={cn(
                            'w-9 h-9 rounded-xl border inline-flex items-center justify-center font-black text-xs transition-all',
                            isExam && !readOnly && 'cursor-pointer active:scale-95',
                            chosen === 'B'
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs ring-2 ring-emerald-500/25'
                              : keyHint === 'B'
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-400 hover:border-emerald-400'
                          )}
                          aria-label={`${bsPayload.label_benar} untuk pernyataan ${idx + 1}`}
                        >
                          {chosen === 'B' ? <Check size={16} className="stroke-[3]" /> : 'B'}
                        </button>
                      </td>
                      <td className="py-3 px-2 text-center align-middle">
                        <button
                          type="button"
                          disabled={!isExam || readOnly}
                          onClick={() => selectRowVal(p.kode, 'S')}
                          className={cn(
                            'w-9 h-9 rounded-xl border inline-flex items-center justify-center font-black text-xs transition-all',
                            isExam && !readOnly && 'cursor-pointer active:scale-95',
                            chosen === 'S'
                              ? 'bg-rose-600 border-rose-600 text-white shadow-xs ring-2 ring-rose-500/25'
                              : keyHint === 'S'
                                ? 'border-rose-500 bg-rose-50 text-rose-700'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-400 hover:border-rose-400'
                          )}
                          aria-label={`${bsPayload.label_salah} untuk pernyataan ${idx + 1}`}
                        >
                          {chosen === 'S' ? <Check size={16} className="stroke-[3]" /> : 'S'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // ── 4. MENJODOHKAN (PREMIS KIRI ↔ PASANGAN KANAN) ──
    if (jenis === 'MENJODOHKAN') {
      const mPayload = normalizeMenjodohkanPayload(soal.opsi_jawaban_json);
      const studentMap = parseCbtKeyValueMap(selectedAnswer);
      const keyMap = parseCbtKeyValueMap(soal.kunci_jawaban);
      const orderedLeft = mPayload.premis?.map((l) => l.kode) || [];
      const rightByCode = new Map(mPayload.pasangan?.map((r, i) => [r.kode, { ...r, displayIdx: i }]) || []);

      if (!isExam) {
        const usedRightCodes = new Set(Object.values(keyMap));
        const distractors = mPayload.pasangan.filter((r) => !usedRightCodes.has(r.kode));
        return (
          <div className={cn('space-y-2', className)}>
            {mPayload.premis?.map((l, idx) => {
              const targetCode = keyMap[l.kode];
              const targetNode = targetCode ? rightByCode.get(targetCode) : undefined;
              return (
                <div
                  key={l.kode}
                  className="p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 grid grid-cols-1 sm:grid-cols-11 gap-2 items-center"
                >
                  <div className="sm:col-span-5 flex items-start gap-2">
                    <span className="w-5 h-5 rounded-md bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="space-y-1 min-w-0">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 break-words whitespace-normal">
                        {l.teks || '-'}
                      </span>
                      {l.gambar_url && (
                        <img
                          src={resolveProfilePhotoUrl(l.gambar_url)}
                          alt={`Premis ${idx + 1}`}
                          className="max-h-20 object-contain rounded border bg-white p-0.5"
                        />
                      )}
                    </div>
                  </div>
                  <div className="sm:col-span-1 flex justify-center text-emerald-600">
                    <ArrowRight size={15} />
                  </div>
                  <div className="sm:col-span-5 flex items-start gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800">
                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 min-w-0">
                      <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 break-words whitespace-normal">
                        {targetNode?.teks || targetCode || '-'}
                      </span>
                      {targetNode?.gambar_url && (
                        <img
                          src={resolveProfilePhotoUrl(targetNode.gambar_url)}
                          alt="Pasangan kunci"
                          className="max-h-20 object-contain rounded border bg-white p-0.5"
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {distractors.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                <span className="font-bold">Pengecoh:</span>
                {distractors?.map((d) => (
                  <span
                    key={d.kode}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    {d.teks || d.kode}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      }

      const assignPair = (leftCode: string, rightCode: string) => {
        if (readOnly) return;
        const nextMap = { ...studentMap };
        if (!rightCode) {
          delete nextMap[leftCode];
        } else {
          nextMap[leftCode] = rightCode;
        }
        onChangeAnswer?.(serializeCbtKeyValueMap(nextMap, orderedLeft));
        setActivePremisCode(null);
      };

      return (
        <div className={cn('space-y-3', className)}>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
            Klik salah satu <strong>Premis Kiri</strong> lalu klik <strong>Pilihan Kanan</strong>, atau pilih langsung melalui menu pasangan pada setiap baris:
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* Kolom Premis Kiri */}
            <div className="lg:col-span-7 space-y-2.5">
              {mPayload.premis?.map((l, idx) => {
                const pairedRightCode = studentMap[l.kode] || '';
                const pairedNode = pairedRightCode ? rightByCode.get(pairedRightCode) : undefined;
                const isFocused = activePremisCode === l.kode;
                const colorBadge = PAIR_BADGE_COLORS[idx % PAIR_BADGE_COLORS.length];

                return (
                  <div
                    key={l.kode}
                    onClick={() => !readOnly && setActivePremisCode(isFocused ? null : l.kode)}
                    className={cn(
                      'p-3 rounded-xl border transition-all space-y-2.5 cursor-pointer',
                      isFocused
                        ? 'border-2 border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40 ring-2 ring-indigo-500/20'
                        : pairedRightCode
                          ? 'border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300'
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          'w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 mt-0.5 border',
                          colorBadge
                        )}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 break-words whitespace-normal">
                          {l.teks || '-'}
                        </p>
                        {l.gambar_url && (
                          <img
                            src={resolveProfilePhotoUrl(l.gambar_url)}
                            alt={`Premis ${idx + 1}`}
                            className="max-h-28 object-contain rounded-lg border bg-white p-1"
                          />
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 pl-8"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Link2 size={13} className="text-indigo-500 shrink-0" />
                      <select
                        disabled={readOnly}
                        value={pairedRightCode}
                        onChange={(e) => assignPair(l.kode, e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">-- Pilih Pasangan Jawaban --</option>
                        {mPayload.pasangan?.map((r, rIdx) => {
                          const letter = String.fromCharCode(65 + rIdx);
                          return (
                            <option key={r.kode} value={r.kode}>
                              {letter}. {r.teks || `(Gambar ${letter})`}
                            </option>
                          );
                        })}
                      </select>
                      {pairedNode && !readOnly && (
                        <button
                          type="button"
                          onClick={() => assignPair(l.kode, '')}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Lepas pasangan"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Kolom Pilihan Pasangan Kanan */}
            <div className="lg:col-span-5 space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 px-1">
                Daftar Pilihan Pasangan
              </div>
              {mPayload.pasangan?.map((r, rIdx) => {
                const letter = String.fromCharCode(65 + rIdx);
                const linkedPremisIndices = mPayload.premis
                  ?.map((l, lIdx) => (studentMap[l.kode] === r.kode ? lIdx : -1))
                  .filter((i) => i !== -1);

                return (
                  <button
                    key={r.kode}
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      if (activePremisCode) {
                        assignPair(activePremisCode, r.kode);
                      } else {
                        const firstUnpaired = mPayload.premis.find((l) => !studentMap[l.kode]);
                        if (firstUnpaired) {
                          assignPair(firstUnpaired.kode, r.kode);
                        }
                      }
                    }}
                    className={cn(
                      'w-full text-left p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 transition-all cursor-pointer',
                      activePremisCode
                        ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/30 hover:border-indigo-500'
                        : linkedPremisIndices.length > 0
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300'
                    )}
                  >
                    <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                      {letter}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      {(r.teks?.trim() || !r.gambar_url) && (
                        <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 break-words whitespace-normal">
                          {r.teks || '-'}
                        </p>
                      )}
                      {r.gambar_url && (
                        <img
                          src={resolveProfilePhotoUrl(r.gambar_url)}
                          alt={`Pilihan ${letter}`}
                          className="max-h-24 object-contain rounded-lg border bg-white p-1"
                        />
                      )}
                    </div>
                    {linkedPremisIndices.length > 0 && (
                      <div className="flex items-center gap-1 shrink-0">
                        {linkedPremisIndices?.map((pIdx) => (
                          <span
                            key={pIdx}
                            className={cn(
                              'w-5 h-5 rounded-md text-[10.5px] font-black flex items-center justify-center border',
                              PAIR_BADGE_COLORS[pIdx % PAIR_BADGE_COLORS.length]
                            )}
                          >
                            {pIdx + 1}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // ── 5. ISIAN SINGKAT (AUTO-GRADED) ──
    if (jenis === 'ISIAN_SINGKAT') {
      const cfg = normalizeTextConfigPayload(soal.opsi_jawaban_json);
      const variants = String(soal.kunci_jawaban || '')
        .split('|')
        ?.map((v) => v.trim())
        .filter(Boolean) || [];

      if (!isExam) {
        return (
          <div
            className={cn(
              'p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-1.5',
              className
            )}
          >
            <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 size={13} />
              <span>
                Kunci Jawaban Diterima ({cfg.case_sensitive ? 'Peka Huruf Besar/Kecil' : 'Huruf Besar/Kecil Bebas'}):
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {variants?.map((v, i) => (
                <span
                  key={`${v}-${i}`}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-xs font-mono font-bold text-emerald-900 dark:text-emerald-200"
                >
                  {v}
                </span>
              ))}
            </div>
          </div>
        );
      }

      return (
        <div className={cn('space-y-2', className)}>
          <input
            type="text"
            disabled={readOnly}
            value={selectedAnswer || ''}
            onChange={(e) => onChangeAnswer?.(e.target.value)}
            placeholder={cfg.placeholder || 'Ketik jawaban singkat Anda di sini...'}
            className="w-full px-4 py-3 rounded-xl border-2 border-indigo-200 dark:border-indigo-800 focus:border-indigo-600 bg-white dark:bg-slate-900 text-sm sm:text-base font-semibold text-slate-900 dark:text-white focus:outline-none shadow-2xs"
          />
          {showKeyInExam && variants.length > 0 && (
            <div className="text-xs font-bold text-emerald-600">
              Kunci: {variants.join(' / ')}
            </div>
          )}
        </div>
      );
    }

    // ── 6. URAIAN / ESAI PANJANG (KOREKSI GURU) ──
    const cfg = normalizeTextConfigPayload(soal.opsi_jawaban_json);
    const maxChars = cfg.max_chars || 4000;
    const textVal = selectedAnswer || '';
    const wordCount = textVal.trim() ? textVal.trim().split(/\s+/).length : 0;

    if (!isExam) {
      return (
        <div
          className={cn(
            'p-3 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 space-y-1',
            className
          )}
        >
          <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
            Pedoman Penskoran / Rubrik Esai Guru:
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
            {soal.kunci_jawaban || '(Dinilai manual oleh Guru Pengampu setelah ujian diserahkan)'}
          </p>
        </div>
      );
    }

    return (
      <div className={cn('space-y-2', className)}>
        <textarea
          rows={6}
          disabled={readOnly}
          maxLength={maxChars}
          value={textVal}
          onChange={(e) => onChangeAnswer?.(e.target.value)}
          placeholder={
            cfg.placeholder || 'Tuliskan jawaban uraian / penjelasan Anda secara lengkap di sini...'
          }
          className="w-full px-4 py-3 rounded-2xl border-2 border-indigo-200 dark:border-indigo-800 focus:border-indigo-600 bg-white dark:bg-slate-900 text-sm leading-relaxed text-slate-900 dark:text-white focus:outline-none shadow-2xs"
        />
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
          <span>{wordCount} kata</span>
          <span>
            {textVal.length} / {maxChars} karakter
          </span>
        </div>
        {showKeyInExam && soal.kunci_jawaban && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-200 whitespace-pre-wrap">
            <strong>Rubrik:</strong> {soal.kunci_jawaban}
          </div>
        )}
      </div>
    );
  }
);

CbtAnswerAreaRenderer.displayName = 'CbtAnswerAreaRenderer';
