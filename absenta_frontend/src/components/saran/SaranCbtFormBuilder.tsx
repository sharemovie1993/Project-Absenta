import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  HelpCircle,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  PlusCircle,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  saranApi,
  type SaranFieldType,
  type SaranFormField,
  type SaranFormOptionItem,
  type SaranKategoriItem,
  type SaranKotakPublic,
  type SaranModeAnonim,
} from '@/api/saran.api';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { DynamicSaranForm } from './DynamicSaranForm';
import {
  SARAN_CHOICE_TYPES,
  SARAN_FIELD_TYPE_OPTIONS,
  SARAN_OPTION_CODES,
  extractClipboardImageFile,
  extractDragDropPayload,
  generateUniqueFieldKey,
  getSaranFieldTypeLabel,
  getSaranOptionBadgeStyle,
  normalizeFieldOptionItems,
  parseSaranOptionLines,
  parseSaranQuestionText,
  reindexOptionItems,
  resolveSaranOptionValue,
} from './saranCbtBuilderHelper';

export interface SaranKotakPreviewMeta {
  nama: string;
  deskripsi: string;
  warna: string;
  mode_anonim: SaranModeAnonim;
  izinkan_lampiran: boolean;
  kategori: SaranKategoriItem[];
}

export interface SaranCbtFormBuilderProps {
  value: SaranFormField[];
  onChange: (next: SaranFormField[]) => void;
  kotakPreviewMeta: SaranKotakPreviewMeta;
}

const CHOICE_QUICK_PRESETS: Array<{ label: string; options: string[] }> = [
  {
    label: 'Skala Setuju (4 Opsi)',
    options: ['Sangat Setuju', 'Setuju', 'Kurang Setuju', 'Tidak Setuju'],
  },
  {
    label: 'Skala Kepuasan (4 Opsi)',
    options: ['Sangat Puas', 'Puas', 'Cukup Puas', 'Kurang Puas'],
  },
  {
    label: 'Frekuensi Perilaku (4 Opsi)',
    options: ['Selalu Konsisten', 'Sering', 'Kadang-kadang', 'Belum Terlihat'],
  },
  {
    label: 'Ya / Tidak',
    options: ['Ya', 'Tidak'],
  },
];

const RATING_SCALE_PRESETS: Array<{ min: string; max: string }> = [
  { min: 'Belum Terlihat', max: 'Sangat Konsisten' },
  { min: 'Sangat Kurang', max: 'Sangat Baik' },
  { min: 'Tidak Setuju', max: 'Sangat Setuju' },
];

function createDefaultField(existing: SaranFormField[], type: SaranFieldType = 'RADIO'): SaranFormField {
  const idx = existing.length;
  const key = generateUniqueFieldKey(`pertanyaan_${idx + 1}`, existing?.map((f) => f.key) || [], idx);
  const defaultOpts: SaranFormOptionItem[] = [
    { kode: 'A', teks: 'Sangat Setuju', gambar_url: null },
    { kode: 'B', teks: 'Setuju', gambar_url: null },
    { kode: 'C', teks: 'Kurang Setuju', gambar_url: null },
    { kode: 'D', teks: 'Tidak Setuju', gambar_url: null },
  ];

  if (SARAN_CHOICE_TYPES.has(type)) {
    return {
      key,
      label: '',
      description: null,
      gambar_url: null,
      type,
      required: true,
      option_items: defaultOpts,
      options: defaultOpts?.map(resolveSaranOptionValue) || [],
    };
  }

  if (type === 'RATING') {
    return {
      key,
      label: '',
      description: null,
      gambar_url: null,
      type: 'RATING',
      required: true,
      scale_min_label: 'Belum Terlihat',
      scale_max_label: 'Sangat Konsisten',
    };
  }

  return {
    key,
    label: '',
    description: null,
    gambar_url: null,
    type,
    required: false,
    placeholder: null,
  };
}

export const SaranCbtFormBuilder: React.FC<SaranCbtFormBuilderProps> = ({
  value,
  onChange,
  kotakPreviewMeta,
}) => {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [showDescKeys, setShowDescKeys] = useState<Record<string, boolean>>({});
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<string | null>(null);
  const [livePreviewOpen, setLivePreviewOpen] = useState(false);

  const uploadImageFile = async (file: File): Promise<string | null> => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Format gambar harus JPG, PNG, atau WEBP.');
      return null;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ukuran gambar maksimal 5 MB.');
      return null;
    }
    try {
      const uploaded = await saranApi.uploadLampiran(file);
      return uploaded.url;
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Gagal mengunggah gambar.';
      toast.error(msg);
      return null;
    }
  };

  const updateFieldByKey = (fieldKey: string, updater: (prev: SaranFormField) => SaranFormField) => {
    onChange(value?.map((f) => (f.key === fieldKey ? updater(f) : f)) || []);
  };

  const updateFieldOptions = (fieldKey: string, rawItems: SaranFormOptionItem[]) => {
    const cleanItems = reindexOptionItems(rawItems);
    updateFieldByKey(fieldKey, (prev) => ({
      ...prev,
      option_items: cleanItems,
      options: cleanItems?.map(resolveSaranOptionValue) || [],
    }));
  };

  const handleChangeFieldType = (field: SaranFormField, nextType: SaranFieldType) => {
    updateFieldByKey(field.key, (prev) => {
      const next: SaranFormField = { ...prev, type: nextType };
      if (SARAN_CHOICE_TYPES.has(nextType)) {
        const items = normalizeFieldOptionItems(prev);
        const hasAnyText = items.some((o) => Boolean(o.teks?.trim() || o.gambar_url));
        const finalItems = hasAnyText
          ? items
          : [
              { kode: 'A', teks: 'Sangat Setuju', gambar_url: null },
              { kode: 'B', teks: 'Setuju', gambar_url: null },
              { kode: 'C', teks: 'Kurang Setuju', gambar_url: null },
              { kode: 'D', teks: 'Tidak Setuju', gambar_url: null },
            ];
        next.option_items = finalItems;
        next.options = finalItems?.map(resolveSaranOptionValue) || [];
      } else if (nextType === 'RATING') {
        next.scale_min_label = prev.scale_min_label || 'Belum Terlihat';
        next.scale_max_label = prev.scale_max_label || 'Sangat Konsisten';
      }
      return next;
    });
  };

  const handleAddQuestion = (preferredType: SaranFieldType = 'RADIO') => {
    if (value.length >= 40) {
      toast.error('Maksimal 40 butir pertanyaan per kotak saran.');
      return;
    }
    const created = createDefaultField(value, preferredType);
    onChange([...value, created]);
    setActiveKey(created.key);
  };

  const handleDuplicateQuestion = (idx: number) => {
    if (value.length >= 40) {
      toast.error('Maksimal 40 butir pertanyaan per kotak saran.');
      return;
    }
    const src = value[idx];
    if (!src) return;
    const newKey = generateUniqueFieldKey(
      `${src.label || src.key}_copy`,
      value?.map((f) => f.key) || [],
      value.length
    );
    const clonedOpts = src.option_items ? src.option_items?.map((o) => ({ ...o })) : undefined;
    const cloned: SaranFormField = {
      ...src,
      key: newKey,
      label: src.label ? `${src.label} (Salinan)` : '',
      option_items: clonedOpts,
      options: src.options ? [...src.options] : undefined,
    };
    const next = [...value];
    next.splice(idx + 1, 0, cloned);
    onChange(next);
    setActiveKey(newKey);
    toast.success(`Butir #${idx + 1} diduplikat.`);
  };

  const handleMoveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onChange(next);
  };

  const handleDeleteQuestion = (fieldKey: string) => {
    onChange(value.filter((f) => f.key !== fieldKey));
    if (activeKey === fieldKey) setActiveKey(null);
  };

  const applySmartParsedQuestion = (field: SaranFormField, rawText: string): boolean => {
    const parsed = parseSaranQuestionText(rawText);
    if (!parsed || !parsed.hasOptions) return false;
    const nextType: SaranFieldType = SARAN_CHOICE_TYPES.has(field.type) ? field.type : 'RADIO';
    const reindexed = reindexOptionItems(parsed.options);
    updateFieldByKey(field.key, (prev) => ({
      ...prev,
      type: nextType,
      label: parsed.question || prev.label,
      option_items: reindexed,
      options: reindexed?.map(resolveSaranOptionValue) || [],
    }));
    toast.success(`Smart Paste CBT: Pertanyaan & ${reindexed.length} opsi otomatis dipisahkan!`);
    return true;
  };

  const handleQuestionPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>, field: SaranFormField) => {
    const imgFile = extractClipboardImageFile(e);
    if (imgFile) {
      e.preventDefault();
      const targetId = `q-img-${field.key}`;
      setUploadingTarget(targetId);
      const url = await uploadImageFile(imgFile);
      setUploadingTarget(null);
      if (url) {
        updateFieldByKey(field.key, (prev) => ({ ...prev, gambar_url: url }));
        toast.success('Gambar stimulus berhasil ditempel!');
      }
      return;
    }

    const pastedText = e.clipboardData?.getData('text/plain') || '';
    if (pastedText && parseSaranQuestionText(pastedText)?.hasOptions) {
      e.preventDefault();
      applySmartParsedQuestion(field, pastedText);
    }
  };

  const handleQuestionDrop = async (e: React.DragEvent<HTMLDivElement>, field: SaranFormField) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    const payload = await extractDragDropPayload(e);

    if (payload.imageFile) {
      const targetId = `q-img-${field.key}`;
      setUploadingTarget(targetId);
      const url = await uploadImageFile(payload.imageFile);
      setUploadingTarget(null);
      if (url) {
        updateFieldByKey(field.key, (prev) => ({ ...prev, gambar_url: url }));
        toast.success('Gambar stimulus berhasil ditambahkan!');
      }
    }

    if (payload.text) {
      if (!applySmartParsedQuestion(field, payload.text)) {
        const cleaned = parseSaranQuestionText(payload.text)?.question || payload.text;
        updateFieldByKey(field.key, (prev) => ({
          ...prev,
          label: prev.label ? `${prev.label}\n${cleaned}` : cleaned,
        }));
      }
    }
  };

  const handleNewZoneDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    if (value.length >= 40) {
      toast.error('Maksimal 40 butir pertanyaan.');
      return;
    }
    const payload = await extractDragDropPayload(e);
    const created = createDefaultField(value, 'RADIO');

    if (payload.imageFile) {
      setUploadingTarget('new-zone');
      const url = await uploadImageFile(payload.imageFile);
      setUploadingTarget(null);
      if (url) created.gambar_url = url;
    }

    if (payload.text) {
      const parsed = parseSaranQuestionText(payload.text);
      if (parsed?.hasOptions) {
        created.type = 'RADIO';
        created.label = parsed.question;
        created.option_items = reindexOptionItems(parsed.options);
        created.options = created.option_items?.map(resolveSaranOptionValue) || [];
        toast.success(`Butir baru dibuat otomatis dengan ${created.option_items.length} opsi!`);
      } else {
        created.type = 'TEXTAREA';
        created.label = parsed?.question || payload.text;
        created.option_items = undefined;
        created.options = undefined;
        toast.success('Butir pertanyaan baru dibuat dari teks yang ditarik.');
      }
    }

    onChange([...value, created]);
    setActiveKey(created.key);
  };

  const handleOptionPaste = async (
    e: React.ClipboardEvent<HTMLInputElement>,
    field: SaranFormField,
    optIdx: number
  ) => {
    if (field.type !== 'SELECT') {
      const imgFile = extractClipboardImageFile(e);
      if (imgFile) {
        e.preventDefault();
        const targetId = `opt-img-${field.key}-${optIdx}`;
        setUploadingTarget(targetId);
        const url = await uploadImageFile(imgFile);
        setUploadingTarget(null);
        if (url) {
          const items = normalizeFieldOptionItems(field);
          if (items[optIdx]) {
            items[optIdx] = { ...items[optIdx], gambar_url: url };
            updateFieldOptions(field.key, items);
            toast.success(`Gambar Opsi ${items[optIdx].kode} ditempel!`);
          }
        }
        return;
      }
    }

    const raw = e.clipboardData?.getData('text/plain') || '';
    const lines = parseSaranOptionLines(raw);
    if (lines.length > 1) {
      e.preventDefault();
      const items = [...normalizeFieldOptionItems(field)];
      for (let i = 0; i < lines.length && optIdx + i < 10; i += 1) {
        const slot = optIdx + i;
        if (items[slot]) {
          items[slot] = { ...items[slot], teks: lines[i] };
        } else {
          items.push({
            kode: SARAN_OPTION_CODES[slot] || String(slot + 1),
            teks: lines[i],
            gambar_url: null,
          });
        }
      }
      updateFieldOptions(field.key, items);
      toast.success(`${Math.min(lines.length, 10 - optIdx)} opsi terisi otomatis!`);
    }
  };

  const handleFinishCard = (field: SaranFormField, addNext = false) => {
    if (!field.label.trim() && !field.gambar_url) {
      toast.error('Tuliskan teks pertanyaan atau unggah gambar stimulus terlebih dahulu.');
      return;
    }
    if (SARAN_CHOICE_TYPES.has(field.type)) {
      const validOpts = normalizeFieldOptionItems(field).filter(
        (o) => Boolean(o.teks.trim() || o.gambar_url)
      );
      if (validOpts.length < 2) {
        toast.error('Pertanyaan pilihan membutuhkan minimal 2 opsi terisi.');
        return;
      }
      updateFieldOptions(field.key, validOpts);
    }
    if (addNext) {
      handleAddQuestion(field.type);
    } else {
      setActiveKey(null);
    }
  };

  const previewKotak: SaranKotakPublic = {
    id: 'preview-draft',
    slug: 'preview-draft',
    nama: kotakPreviewMeta.nama || 'Pratinjau Kotak Saran Digital',
    deskripsi:
      kotakPreviewMeta.deskripsi ||
      'Tampilan interaktif sebagaimana dilihat oleh Guru, Siswa, Tendik, Orang Tua, atau Tamu.',
    warna: kotakPreviewMeta.warna || '#6366f1',
    mode_anonim: kotakPreviewMeta.mode_anonim,
    izinkan_lampiran: kotakPreviewMeta.izinkan_lampiran,
    form_schema: value.filter((f) => Boolean(f.label.trim() || f.gambar_url)),
    kategori:
      kotakPreviewMeta.kategori?.map((k) => ({
        id: k.id,
        nama: k.nama,
      })) || [],
  };

  return (
    <div className="space-y-4">
      {/* Top Action & Info Strip ala CBT Bank Soal */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50/90 via-white to-blue-50/70 dark:from-indigo-950/40 dark:via-slate-900 dark:to-blue-950/25 border border-indigo-200/80 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black">
              {value.length} Butir
            </span>
            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              Editor Pertanyaan Kuesioner &amp; Formulir (Gaya CBT)
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Mendukung <strong>Smart Paste</strong> soal + opsi (<code>A. B. C. D.</code>) dari Word/PDF, tempel screenshot (<code>Ctrl+V</code>), gambar per opsi, &amp; skala Likert 1–5.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLivePreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Pratinjau Live</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddQuestion('RADIO')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Pertanyaan</span>
          </button>
        </div>
      </div>

      {/* Daftar Kartu Pertanyaan Inline */}
      {value.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragTarget('empty-zone');
          }}
          onDragLeave={() => setDragTarget(null)}
          onDrop={(e) => void handleNewZoneDrop(e)}
          className={cn(
            'p-8 rounded-2xl border-2 border-dashed text-center space-y-3 transition-colors',
            dragTarget === 'empty-zone'
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
          )}
        >
          <div className="w-11 h-11 rounded-2xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white">
              Belum Ada Pertanyaan Kuesioner Tambahan
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Formulir standar (Kategori, Judul, Isi Saran) tetap aktif. Tambahkan butir pertanyaan ala CBT untuk membuat survei pilihan ganda, kotak centang, atau skala refleksi PKKS 1–5.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleAddQuestion('RADIO')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Buat Pilihan Ganda
            </button>
            <button
              type="button"
              onClick={() => handleAddQuestion('RATING')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer"
            >
              <Star className="w-3.5 h-3.5" /> Buat Skala Rating 1–5
            </button>
            <button
              type="button"
              onClick={() => handleAddQuestion('TEXTAREA')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Buat Pertanyaan Uraian
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {value?.map((field, idx) => {
            const isEditing = activeKey === field.key;
            const optionItems = normalizeFieldOptionItems(field);
            const showDesc = Boolean(showDescKeys[field.key] || field.description);

            // ── MODE 1: KARTU EDITOR INLINE AKTIF ALA CBT ──
            if (isEditing) {
              return (
                <div
                  key={field.key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragTarget(field.key);
                  }}
                  onDragLeave={() => setDragTarget(null)}
                  onDrop={(e) => void handleQuestionDrop(e, field)}
                  className={cn(
                    'rounded-2xl border-2 border-indigo-500/90 border-l-[6px] border-l-indigo-600 bg-white dark:bg-slate-900 shadow-lg p-4 space-y-3.5 transition-all',
                    dragTarget === field.key && 'ring-4 ring-indigo-500/25 bg-indigo-50/20'
                  )}
                >
                  {/* Top Bar: Nomor, Tipe Pertanyaan, & Wajib Diisi */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-black">
                        Butir #{idx + 1}
                      </span>
                      <select
                        value={field.type}
                        onChange={(e) => handleChangeFieldType(field, e.target.value as SaranFieldType)}
                        className="px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {SARAN_FIELD_TYPE_OPTIONS?.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(field.required)}
                          onChange={(e) =>
                            updateFieldByKey(field.key, (prev) => ({ ...prev, required: e.target.checked }))
                          }
                          className="w-3.5 h-3.5 rounded text-indigo-600"
                        />
                        <span>Wajib Diisi</span>
                      </label>
                    </div>
                  </div>

                  {/* Area Teks Pertanyaan & Stimulus Gambar */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Teks Pertanyaan / Pernyataan <span className="text-rose-500">*</span>
                      </label>
                      <span className="inline-flex items-center gap-1 text-[10.5px] text-indigo-600 dark:text-indigo-400 font-semibold">
                        <Sparkles className="w-3 h-3" />
                        Tips: Paste soal lengkap beserta opsi A. B. C. atau Ctrl+V gambar di sini
                      </span>
                    </div>

                    <textarea
                      rows={3}
                      autoFocus
                      value={field.label}
                      onChange={(e) =>
                        updateFieldByKey(field.key, (prev) => ({ ...prev, label: e.target.value }))
                      }
                      onPaste={(e) => void handleQuestionPaste(e, field)}
                      placeholder="Ketik pertanyaan, atau paste langsung teks soal beserta pilihan A. B. C. D. dari Word/PDF..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 text-xs sm:text-[13px] font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
                    />

                    {/* Tombol Aksi Stimulus & Deskripsi Bantuan */}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-indigo-400 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors">
                        {uploadingTarget === `q-img-${field.key}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                        <span>{field.gambar_url ? 'Ganti Gambar Stimulus' : 'Sisipkan Gambar Stimulus'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            setUploadingTarget(`q-img-${field.key}`);
                            const url = await uploadImageFile(f);
                            setUploadingTarget(null);
                            if (url) {
                              updateFieldByKey(field.key, (prev) => ({ ...prev, gambar_url: url }));
                              toast.success('Gambar stimulus diunggah.');
                            }
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          setShowDescKeys((prev) => ({ ...prev, [field.key]: !showDesc }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-indigo-400 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                        <span>{showDesc ? 'Sembunyikan Petunjuk' : '+ Petunjuk / Subjudul'}</span>
                      </button>
                    </div>

                    {showDesc && (
                      <input
                        type="text"
                        value={field.description || ''}
                        onChange={(e) =>
                          updateFieldByKey(field.key, (prev) => ({
                            ...prev,
                            description: e.target.value || null,
                          }))
                        }
                        placeholder="Petunjuk tambahan opsional (misal: Pilih berdasarkan pengalaman semester ini)..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
                      />
                    )}

                    {field.gambar_url && (
                      <div className="relative inline-block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1.5">
                        <img
                          src={resolveProfilePhotoUrl(field.gambar_url)}
                          alt="Stimulus pertanyaan"
                          className="max-h-44 object-contain rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateFieldByKey(field.key, (prev) => ({ ...prev, gambar_url: null }))
                          }
                          className="absolute top-2 right-2 p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white shadow cursor-pointer"
                          title="Hapus gambar stimulus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Konfigurasi Jawaban Sesuai Tipe */}
                  {SARAN_CHOICE_TYPES.has(field.type) && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Daftar Opsi Pilihan ({optionItems.length}/10)
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10.5px] text-slate-400 mr-1">Isi Cepat:</span>
                          {CHOICE_QUICK_PRESETS?.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                updateFieldOptions(
                                  field.key,
                                  preset.options?.map((teks, pIdx) => ({
                                    kode: SARAN_OPTION_CODES[pIdx] || String(pIdx + 1),
                                    teks,
                                    gambar_url: null,
                                  })) || []
                                )
                              }
                              className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-[10.5px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer transition-colors"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {optionItems?.map((opt, optIdx) => {
                          const optUploadId = `opt-img-${field.key}-${optIdx}`;
                          return (
                            <div
                              key={opt.kode}
                              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    'w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 border',
                                    getSaranOptionBadgeStyle(opt.kode, false)
                                  )}
                                >
                                  {opt.kode}
                                </span>

                                <input
                                  type="text"
                                  value={opt.teks}
                                  onChange={(e) => {
                                    const next = [...optionItems];
                                    next[optIdx] = { ...next[optIdx], teks: e.target.value };
                                    updateFieldOptions(field.key, next);
                                  }}
                                  onPaste={(e) => void handleOptionPaste(e, field, optIdx)}
                                  onKeyDown={(e) => {
                                    if (
                                      e.key === 'Enter' &&
                                      optIdx === optionItems.length - 1 &&
                                      optionItems.length < 10
                                    ) {
                                      e.preventDefault();
                                      updateFieldOptions(field.key, [
                                        ...optionItems,
                                        {
                                          kode: SARAN_OPTION_CODES[optionItems.length] || 'X',
                                          teks: '',
                                          gambar_url: null,
                                        },
                                      ]);
                                    }
                                  }}
                                  placeholder={`Teks pilihan ${opt.kode} (bisa paste daftar multi-baris)...`}
                                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />

                                {field.type !== 'SELECT' && (
                                  <label
                                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-slate-500 hover:text-indigo-600 cursor-pointer shrink-0"
                                    title={`Unggah gambar untuk Opsi ${opt.kode}`}
                                  >
                                    {uploadingTarget === optUploadId ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                                    ) : (
                                      <ImagePlus className="w-3.5 h-3.5" />
                                    )}
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      className="hidden"
                                      onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        e.target.value = '';
                                        if (!f) return;
                                        setUploadingTarget(optUploadId);
                                        const url = await uploadImageFile(f);
                                        setUploadingTarget(null);
                                        if (url) {
                                          const next = [...optionItems];
                                          next[optIdx] = { ...next[optIdx], gambar_url: url };
                                          updateFieldOptions(field.key, next);
                                        }
                                      }}
                                    />
                                  </label>
                                )}

                                <button
                                  type="button"
                                  disabled={optionItems.length <= 2}
                                  onClick={() => {
                                    const next = optionItems.filter((_, i) => i !== optIdx);
                                    updateFieldOptions(field.key, next);
                                  }}
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-30 cursor-pointer shrink-0"
                                  title="Hapus opsi"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {opt.gambar_url && field.type !== 'SELECT' && (
                                <div className="pl-9 flex items-start gap-2">
                                  <div className="relative inline-block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white p-1">
                                    <img
                                      src={resolveProfilePhotoUrl(opt.gambar_url)}
                                      alt={`Opsi ${opt.kode}`}
                                      className="max-h-24 object-contain"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = [...optionItems];
                                        next[optIdx] = { ...next[optIdx], gambar_url: null };
                                        updateFieldOptions(field.key, next);
                                      }}
                                      className="absolute top-1 right-1 p-1 rounded bg-rose-600 text-white cursor-pointer"
                                      title="Hapus gambar opsi"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {optionItems.length < 10 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateFieldOptions(field.key, [
                              ...optionItems,
                              {
                                kode: SARAN_OPTION_CODES[optionItems.length] || String(optionItems.length + 1),
                                teks: '',
                                gambar_url: null,
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah Opsi {SARAN_OPTION_CODES[optionItems.length]}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {field.type === 'RATING' && (
                    <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1 text-amber-500">
                          {[1, 2, 3, 4, 5]?.map((n) => (
                            <span
                              key={n}
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-700 dark:text-amber-300"
                            >
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {n}
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {RATING_SCALE_PRESETS?.map((sp) => (
                            <button
                              key={`${sp.min}-${sp.max}`}
                              type="button"
                              onClick={() =>
                                updateFieldByKey(field.key, (prev) => ({
                                  ...prev,
                                  scale_min_label: sp.min,
                                  scale_max_label: sp.max,
                                }))
                              }
                              className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-[10.5px] font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                            >
                              {sp.min} ↔ {sp.max}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Label Ujung Skor 1 (Terendah)
                          </label>
                          <input
                            type="text"
                            value={field.scale_min_label || ''}
                            onChange={(e) =>
                              updateFieldByKey(field.key, (prev) => ({
                                ...prev,
                                scale_min_label: e.target.value || null,
                              }))
                            }
                            placeholder="Contoh: Belum Terlihat / Sangat Kurang"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Label Ujung Skor 5 (Tertinggi)
                          </label>
                          <input
                            type="text"
                            value={field.scale_max_label || ''}
                            onChange={(e) =>
                              updateFieldByKey(field.key, (prev) => ({
                                ...prev,
                                scale_max_label: e.target.value || null,
                              }))
                            }
                            placeholder="Contoh: Sangat Konsisten / Sangat Baik"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {(field.type === 'TEXT' || field.type === 'TEXTAREA' || field.type === 'NUMBER') && (
                    <div className="pt-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Placeholder / Contoh Jawaban (Opsional)
                      </label>
                      <input
                        type="text"
                        value={field.placeholder || ''}
                        onChange={(e) =>
                          updateFieldByKey(field.key, (prev) => ({
                            ...prev,
                            placeholder: e.target.value || null,
                          }))
                        }
                        placeholder="Teks bayangan di dalam kolom input responden..."
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </div>
                  )}

                  {/* Footer Kartu Editor Inline ala CBT */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDuplicateQuestion(idx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" /> Duplikat
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(field.key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleFinishCard(field, true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-200 text-xs font-bold cursor-pointer"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>Simpan &amp; + Berikutnya</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFinishCard(field, false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-2xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Selesai Edit</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            // ── MODE 2: KARTU RINGKASAN CBT (KLIK UNTUK EDIT INLINE) ──
            return (
              <div
                key={field.key}
                onClick={() => setActiveKey(field.key)}
                className="group rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-700 bg-white dark:bg-slate-950 p-3.5 space-y-2.5 transition-all cursor-pointer shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[11px] font-black">
                      #{idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10.5px] font-bold">
                      {getSaranFieldTypeLabel(field.type)}
                    </span>
                    {field.required && (
                      <span className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-[10.5px] font-bold">
                        Wajib
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveKey(field.key)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveQuestion(idx, -1)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Geser naik"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === value.length - 1}
                      onClick={() => handleMoveQuestion(idx, 1)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Geser turun"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateQuestion(idx)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                      title="Duplikat butir"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(field.key)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      title="Hapus butir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white whitespace-pre-wrap break-words leading-snug">
                    {field.label || (
                      <span className="italic text-slate-400">(Pertanyaan belum diisi — klik untuk mengedit)</span>
                    )}
                  </div>
                  {field.description && (
                    <div className="text-[11px] text-slate-500">{field.description}</div>
                  )}
                </div>

                {field.gambar_url && (
                  <img
                    src={resolveProfilePhotoUrl(field.gambar_url)}
                    alt={`Stimulus #${idx + 1}`}
                    className="max-h-28 object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 p-1"
                  />
                )}

                {/* Pratinjau Ringkas Opsi / Skala */}
                {SARAN_CHOICE_TYPES.has(field.type) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                    {optionItems
                      .filter((o) => Boolean(o.teks.trim() || o.gambar_url))
                      ?.map((opt) => (
                        <div
                          key={opt.kode}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center gap-2 min-w-0"
                        >
                          <span
                            className={cn(
                              'w-5 h-5 rounded-md flex items-center justify-center text-[10.5px] shrink-0 border',
                              getSaranOptionBadgeStyle(opt.kode, false)
                            )}
                          >
                            {opt.kode}
                          </span>
                          <span className="text-xs text-slate-700 dark:text-slate-200 break-words whitespace-normal leading-tight">
                            {opt.teks || '(Gambar)'}
                          </span>
                        </div>
                      ))}
                  </div>
                ) : field.type === 'RATING' ? (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300">
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5]?.map((s) => (
                        <Star key={s} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      ))}
                    </span>
                    <span className="text-slate-500">
                      1 = {field.scale_min_label || 'Sangat Kurang'} • 5 ={' '}
                      {field.scale_max_label || 'Sangat Baik'}
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })}

          {/* Dropzone & Tombol Tambah di Bawah Daftar */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('bottom-zone');
            }}
            onDragLeave={() => setDragTarget(null)}
            onDrop={(e) => void handleNewZoneDrop(e)}
            className={cn(
              'p-3 rounded-2xl border-2 border-dashed flex flex-wrap items-center justify-between gap-2 transition-colors',
              dragTarget === 'bottom-zone'
                ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30'
            )}
          >
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {uploadingTarget === 'new-zone'
                ? 'Mengunggah gambar soal...'
                : 'Tarik & lepas teks soal dari Word/Browser ke kotak ini, atau pilih tipe butir baru:'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddQuestion('RADIO')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Pilihan Ganda
              </button>
              <button
                type="button"
                onClick={() => handleAddQuestion('CHECKBOX')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Multi-Pilihan
              </button>
              <button
                type="button"
                onClick={() => handleAddQuestion('RATING')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-bold cursor-pointer"
              >
                <Star className="w-3 h-3" /> Skala 1–5
              </button>
              <button
                type="button"
                onClick={() => handleAddQuestion('TEXTAREA')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Uraian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Live Responden (Konsep CbtStudentLivePreviewModal) */}
      {livePreviewOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-indigo-50/60 dark:bg-indigo-950/30 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: previewKotak.warna || '#6366f1' }}
                >
                  <Eye className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    Pratinjau Live Responden — {previewKotak.nama}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Simulasi interaktif formulir yang akan dilihat &amp; diisi oleh warga sekolah
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLivePreviewOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <DynamicSaranForm kotak={previewKotak} mode="auth" previewMode />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
