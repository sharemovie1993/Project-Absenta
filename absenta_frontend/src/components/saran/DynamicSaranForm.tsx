import React, { useState, useEffect, useRef } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Loader2,
  Lock,
  Send,
  Star,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  saranApi,
  type SaranFormField,
  type SaranJawabanValue,
  type SaranKotakPublic,
  type SaranSubmitReceipt,
} from '@/api/saran.api';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import {
  getSaranOptionBadgeStyle,
  getSaranOptionCardStyle,
  normalizeFieldOptionItems,
  resolveSaranOptionValue,
} from './saranCbtBuilderHelper';

export interface DynamicSaranFormProps {
  kotak: SaranKotakPublic;
  mode: 'auth' | 'parent' | 'public';
  tenantSlug?: string;
  previewMode?: boolean;
  onSubmitted?: (receipt: SaranSubmitReceipt) => void;
}

function isAnswerEmpty(field: SaranFormField, val: SaranJawabanValue | undefined): boolean {
  if (val === undefined || val === null) return true;
  if (field.type === 'CHECKBOX') {
    return !Array.isArray(val) || val.length === 0;
  }
  if (field.type === 'RATING') {
    const n = Number(val);
    return !Number.isFinite(n) || n < 1;
  }
  return String(val).trim() === '';
}

export const DynamicSaranForm: React.FC<DynamicSaranFormProps> = React.memo(
  ({ kotak, mode, tenantSlug, previewMode = false, onSubmitted }) => {
    const [kategoriId, setKategoriId] = useState<string>('');
    const [judul, setJudul] = useState('');
    const [isi, setIsi] = useState('');
    const [jawaban, setJawaban] = useState<Record<string, SaranJawabanValue>>({});
    const [isAnonim, setIsAnonim] = useState<boolean>(kotak.mode_anonim === 'WAJIB_ANONIM');
    const [namaPengirim, setNamaPengirim] = useState('');
    const [kontakPengirim, setKontakPengirim] = useState('');
    const [lampiranUrl, setLampiranUrl] = useState('');
    const [uploading, setUploading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [receipt, setReceipt] = useState<SaranSubmitReceipt | null>(null);
    const [honeypot, setHoneypot] = useState('');
    const openedAtRef = useRef<number>(Date.now());

    const hasDynamicQuestions = Array.isArray(kotak.form_schema) && kotak.form_schema.length > 0;

    useEffect(() => {
      setKategoriId(kotak.kategori?.[0]?.id || '');
      setJudul('');
      setIsi('');
      setJawaban({});
      setIsAnonim(kotak.mode_anonim === 'WAJIB_ANONIM');
      setNamaPengirim('');
      setKontakPengirim('');
      setLampiranUrl('');
      setReceipt(null);
      setHoneypot('');
      openedAtRef.current = Date.now();
    }, [kotak.id, kotak.mode_anonim, kotak.kategori]);

    const handleUpload = async (file?: File) => {
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        toast.error('Format lampiran harus JPG, PNG, atau WEBP.');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error('Ukuran foto maksimal 5 MB.');
        return;
      }
      if (previewMode) {
        toast.success('Mode Pratinjau: Simulasi unggah lampiran berhasil.');
        return;
      }
      setUploading(true);
      try {
        const res =
          mode === 'parent'
            ? await saranApi.parentUploadLampiran(file)
            : mode === 'public'
              ? await saranApi.publicUploadLampiran(file, tenantSlug)
              : await saranApi.uploadLampiran(file);
        setLampiranUrl(res.url);
        toast.success('Lampiran foto berhasil diunggah.');
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Gagal mengunggah lampiran.';
        toast.error(msg);
      } finally {
        setUploading(false);
      }
    };

    const toggleCheckboxValue = (fieldKey: string, optVal: string) => {
      setJawaban((prev) => {
        const curr = Array.isArray(prev[fieldKey]) ? (prev[fieldKey] as string[]) : [];
        const exists = curr.includes(optVal);
        const next = exists ? curr.filter((x) => x !== optVal) : [...curr, optVal];
        return { ...prev, [fieldKey]: next };
      });
    };

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const effectiveAnonim =
        kotak.mode_anonim === 'WAJIB_ANONIM'
          ? true
          : kotak.mode_anonim === 'WAJIB_IDENTITAS'
            ? false
            : isAnonim;

      if (hasDynamicQuestions) {
        for (let i = 0; i < kotak.form_schema.length; i += 1) {
          const field = kotak.form_schema[i];
          if (field.required && isAnswerEmpty(field, jawaban[field.key])) {
            toast.error(`Pertanyaan #${i + 1} wajib dijawab.`);
            return;
          }
        }
      }

      const answeredCount = Object.entries(jawaban).filter(([, v]) => {
        if (Array.isArray(v)) return v.length > 0;
        return v !== undefined && v !== null && String(v).trim() !== '';
      }).length;

      if (!isi.trim() && answeredCount === 0) {
        toast.error('Mohon tuliskan isi saran atau jawab pertanyaan formulir.');
        return;
      }

      if (!effectiveAnonim && mode === 'public' && !namaPengirim.trim()) {
        toast.error('Mohon isi nama pengirim.');
        return;
      }

      if (previewMode) {
        toast.success('Mode Pratinjau Live: Seluruh jawaban valid & siap dikirim responden!');
        return;
      }

      setSubmitting(true);
      try {
        const cleanedJawaban: Record<string, SaranJawabanValue> = {};
        Object.entries(jawaban).forEach(([k, v]) => {
          if (Array.isArray(v)) {
            if (v.length > 0) cleanedJawaban[k] = v;
          } else if (v !== undefined && v !== null && String(v).trim() !== '') {
            cleanedJawaban[k] = v;
          }
        });

        const payload = {
          kategori_id: kategoriId || undefined,
          judul: judul.trim() || undefined,
          isi: isi.trim() || undefined,
          jawaban: Object.keys(cleanedJawaban).length > 0 ? cleanedJawaban : undefined,
          is_anonim: effectiveAnonim,
          nama_pengirim: effectiveAnonim ? undefined : namaPengirim.trim() || undefined,
          kontak_pengirim: effectiveAnonim ? undefined : kontakPengirim.trim() || undefined,
          lampiran_url: kotak.izinkan_lampiran && lampiranUrl ? lampiranUrl : undefined,
          ...(mode === 'public'
            ? {
                website: honeypot || undefined,
                elapsed_ms: Math.max(0, Date.now() - openedAtRef.current),
              }
            : {}),
        };

        const res =
          mode === 'parent'
            ? await saranApi.parentSubmitSaran(kotak.slug, payload)
            : mode === 'public'
              ? await saranApi.publicSubmitSaran(kotak.slug, payload, tenantSlug)
              : await saranApi.submitSaran(kotak.slug, payload);

        setReceipt(res);
        toast.success('Saran Anda berhasil dikirim!');
        onSubmitted?.(res);
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Gagal mengirim saran.';
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
    };

    const handleCopyTicket = async () => {
      if (!receipt?.kode_tiket) return;
      try {
        await navigator.clipboard.writeText(receipt.kode_tiket);
        toast.success('Nomor tiket disalin!');
      } catch {
        toast.success(`Nomor tiket: ${receipt.kode_tiket}`);
      }
    };

    if (receipt) {
      return (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-md">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Saran Berhasil Dikirim
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {receipt.pesan}
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 shadow-xs">
            <span className="text-xs text-slate-500">Nomor Tiket:</span>
            <span className="font-mono font-extrabold text-sm text-indigo-600 dark:text-indigo-400">
              {receipt.kode_tiket}
            </span>
            <button
              type="button"
              onClick={handleCopyTicket}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              title="Salin nomor tiket"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Status: <strong>{receipt.status}</strong> •{' '}
            {receipt.is_anonim ? 'Identitas tidak disimpan (Anonim Penuh)' : 'Identitas tercatat'}
          </div>
          <div>
            <button
              type="button"
              onClick={() => {
                setReceipt(null);
                setJudul('');
                setIsi('');
                setJawaban({});
                setLampiranUrl('');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Kirim Saran Lain
            </button>
          </div>
        </div>
      );
    }

    const effectiveAnonim =
      kotak.mode_anonim === 'WAJIB_ANONIM'
        ? true
        : kotak.mode_anonim === 'WAJIB_IDENTITAS'
          ? false
          : isAnonim;

    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Honeypot antispam (tersembunyi dari pengguna & pembaca layar) */}
        {mode === 'public' && (
          <div className="hidden" aria-hidden="true">
            <label htmlFor="saran-hp-website">Website</label>
            <input
              id="saran-hp-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>
        )}

        {/* Privasi & Anonimitas */}
        <div className="p-3.5 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/50 bg-indigo-50/70 dark:bg-indigo-950/30 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {effectiveAnonim ? (
              <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
            ) : (
              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            )}
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {kotak.mode_anonim === 'WAJIB_ANONIM'
                  ? 'Mode Anonim Penuh (Otomatis)'
                  : kotak.mode_anonim === 'WAJIB_IDENTITAS'
                    ? 'Wajib Identitas Pengirim'
                    : 'Kirim Secara Anonim (Rahasia)'}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {effectiveAnonim
                  ? 'Identitas akun, nama, dan kontak Anda tidak disimpan sama sekali oleh sistem.'
                  : 'Identitas Anda tercatat agar pengelola dapat memberi tindak lanjut langsung.'}
              </p>
            </div>
          </div>
          {kotak.mode_anonim === 'OPSIONAL' && (
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={isAnonim}
                onChange={(e) => setIsAnonim(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Anonim</span>
            </label>
          )}
        </div>

        {/* Identitas Pengirim */}
        {!effectiveAnonim && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {mode === 'public' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Nama Pengirim <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={namaPengirim}
                  onChange={(e) => setNamaPengirim(e.target.value)}
                  placeholder="Nama lengkap Anda"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
            <div className={mode === 'public' ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                No. WhatsApp / Email (Opsional, untuk notifikasi tindak lanjut)
              </label>
              <input
                type="text"
                value={kontakPengirim}
                onChange={(e) => setKontakPengirim(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        )}

        {/* Kategori */}
        {kotak.kategori && kotak.kategori.length > 0 && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Kategori / Bidang Tujuan
            </label>
            <select
              value={kategoriId}
              onChange={(e) => setKategoriId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {kotak.kategori?.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Judul */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Judul / Topik Singkat (Opsional)
          </label>
          <input
            type="text"
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            maxLength={180}
            placeholder="Ringkasan topik saran atau masukan Anda"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Butir Pertanyaan Kuesioner / Formulir Dinamis ala CBT */}
        {hasDynamicQuestions && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Daftar Pertanyaan ({kotak.form_schema.length} Butir)
              </div>
              <div className="text-[10.5px] text-slate-400">
                Tanda <span className="text-rose-500 font-bold">*</span> wajib dijawab
              </div>
            </div>

            {kotak.form_schema?.map((field, qIdx) => {
              const val = jawaban[field.key];
              const optionItems = normalizeFieldOptionItems(field);
              const hasOptionImages = optionItems.some((o) => Boolean(o.gambar_url));
              const maxOptLen = Math.max(0, ...(optionItems?.map((o) => (o.teks || '').length) || [0]));
              const useTwoColGrid =
                !hasOptionImages && optionItems.length >= 2 && optionItems.length <= 6 && maxOptLen <= 26;

              return (
                <div
                  key={field.key}
                  className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black shrink-0 mt-0.5">
                      #{qIdx + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white whitespace-pre-wrap leading-relaxed break-words">
                        {field.label}
                        {field.required && <span className="text-rose-500 ml-1">*</span>}
                      </div>
                      {field.description && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {field.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {field.gambar_url && (
                    <div className="pl-0 sm:pl-9">
                      <img
                        src={resolveProfilePhotoUrl(field.gambar_url)}
                        alt={`Ilustrasi #${qIdx + 1}`}
                        className="max-h-52 object-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-1.5"
                      />
                    </div>
                  )}

                  <div className="pl-0 sm:pl-9 pt-0.5">
                    {field.type === 'RADIO' ? (
                      <div className={cn('grid gap-2', useTwoColGrid ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                        {optionItems?.map((opt) => {
                          const optVal = resolveSaranOptionValue(opt);
                          const selected = String(val ?? '') === optVal;
                          return (
                            <button
                              key={opt.kode}
                              type="button"
                              onClick={() =>
                                setJawaban((p) => ({
                                  ...p,
                                  [field.key]: selected && !field.required ? '' : optVal,
                                }))
                              }
                              className={cn(
                                'w-full text-left p-2.5 sm:p-3 rounded-xl flex items-start gap-2.5 transition-all cursor-pointer select-none',
                                getSaranOptionCardStyle(opt.kode, selected)
                              )}
                            >
                              <span
                                className={cn(
                                  'w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-xs shrink-0 border transition-colors mt-0.5',
                                  getSaranOptionBadgeStyle(opt.kode, selected)
                                )}
                              >
                                {opt.kode}
                              </span>
                              <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
                                {(opt.teks?.trim() || !opt.gambar_url) && (
                                  <div className="text-xs sm:text-[13px] font-semibold leading-snug break-words whitespace-normal">
                                    {opt.teks || optVal}
                                  </div>
                                )}
                                {opt.gambar_url && (
                                  <img
                                    src={resolveProfilePhotoUrl(opt.gambar_url)}
                                    alt={`Opsi ${opt.kode}`}
                                    className="max-h-32 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
                                  />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : field.type === 'CHECKBOX' ? (
                      <div className="space-y-1.5">
                        <div className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Dapat memilih lebih dari satu pilihan:
                        </div>
                        <div className={cn('grid gap-2', useTwoColGrid ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                          {optionItems?.map((opt) => {
                            const optVal = resolveSaranOptionValue(opt);
                            const selectedArr = Array.isArray(val) ? val : [];
                            const selected = selectedArr.includes(optVal);
                            return (
                              <button
                                key={opt.kode}
                                type="button"
                                onClick={() => toggleCheckboxValue(field.key, optVal)}
                                className={cn(
                                  'w-full text-left p-2.5 sm:p-3 rounded-xl flex items-start gap-2.5 transition-all cursor-pointer select-none',
                                  getSaranOptionCardStyle(opt.kode, selected)
                                )}
                              >
                                <span
                                  className={cn(
                                    'w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-xs shrink-0 border transition-colors mt-0.5',
                                    getSaranOptionBadgeStyle(opt.kode, selected)
                                  )}
                                >
                                  {selected ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : opt.kode}
                                </span>
                                <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
                                  {(opt.teks?.trim() || !opt.gambar_url) && (
                                    <div className="text-xs sm:text-[13px] font-semibold leading-snug break-words whitespace-normal">
                                      {opt.teks || optVal}
                                    </div>
                                  )}
                                  {opt.gambar_url && (
                                    <img
                                      src={resolveProfilePhotoUrl(opt.gambar_url)}
                                      alt={`Opsi ${opt.kode}`}
                                      className="max-h-32 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
                                    />
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : field.type === 'SELECT' ? (
                      <select
                        value={String(val ?? '')}
                        onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">-- Pilih Jawaban --</option>
                        {optionItems?.map((opt) => {
                          const optVal = resolveSaranOptionValue(opt);
                          return (
                            <option key={opt.kode} value={optVal}>
                              {opt.kode}. {optVal}
                            </option>
                          );
                        })}
                      </select>
                    ) : field.type === 'RATING' ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[1, 2, 3, 4, 5]?.map((star) => {
                            const currentNum = Number(val ?? 0);
                            const active = currentNum >= star;
                            const exact = currentNum === star;
                            return (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setJawaban((p) => ({ ...p, [field.key]: star }))}
                                className={cn(
                                  'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-all',
                                  exact
                                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 ring-2 ring-amber-400/30'
                                    : active
                                      ? 'border-amber-300 bg-amber-50/50 dark:bg-amber-950/25 text-amber-700 dark:text-amber-300'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:border-amber-300'
                                )}
                                aria-label={`Skor ${star} dari 5`}
                              >
                                <Star
                                  className={cn(
                                    'w-4 h-4',
                                    active
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-300 dark:text-slate-600'
                                  )}
                                />
                                <span>{star}</span>
                              </button>
                            );
                          })}
                          {Number(val ?? 0) > 0 && (
                            <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400 ml-1">
                              Skor: {String(val)} / 5
                            </span>
                          )}
                        </div>
                        {(field.scale_min_label || field.scale_max_label) && (
                          <div className="flex items-center justify-between max-w-xs text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                            <span>1 = {field.scale_min_label || 'Sangat Kurang'}</span>
                            <span>5 = {field.scale_max_label || 'Sangat Baik'}</span>
                          </div>
                        )}
                      </div>
                    ) : field.type === 'TEXTAREA' ? (
                      <textarea
                        rows={3}
                        value={String(val ?? '')}
                        placeholder={field.placeholder || 'Tuliskan jawaban uraian Anda...'}
                        onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : field.type === 'NUMBER' ? (
                      <input
                        type="number"
                        value={val !== undefined && val !== null && !Array.isArray(val) ? val : ''}
                        placeholder={field.placeholder || 'Masukkan angka...'}
                        onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : (
                      <input
                        type="text"
                        value={String(val ?? '')}
                        placeholder={field.placeholder || 'Ketik jawaban singkat...'}
                        onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Isi Saran / Catatan Tambahan */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            {hasDynamicQuestions ? (
              'Catatan / Masukan Tambahan (Opsional)'
            ) : (
              <>
                Isi Saran / Masukan / Aspirasi <span className="text-rose-500">*</span>
              </>
            )}
          </label>
          <textarea
            value={isi}
            onChange={(e) => setIsi(e.target.value)}
            rows={hasDynamicQuestions ? 3 : 4}
            maxLength={3500}
            placeholder={
              hasDynamicQuestions
                ? 'Tambahkan catatan, saran, atau konteks pendukung lainnya bila perlu...'
                : 'Tuliskan saran, keluhan, atau ide perbaikan secara jelas dan konstruktif...'
            }
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Lampiran Foto */}
        {kotak.izinkan_lampiran && (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
              Lampiran Foto (Opsional, maks. 5 MB)
            </label>
            {lampiranUrl ? (
              <div className="relative inline-block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <img
                  src={resolveProfilePhotoUrl(lampiranUrl)}
                  alt="Lampiran saran"
                  className="max-h-40 object-contain bg-slate-100 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setLampiranUrl('')}
                  className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 shadow cursor-pointer"
                  title="Hapus foto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer transition-colors">
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                    <span>Mengunggah foto...</span>
                  </>
                ) : (
                  <>
                    <ImagePlus className="w-4 h-4 text-indigo-600" />
                    <span>Pilih Foto Pendukung (JPG / PNG / WEBP)</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => void handleUpload(e.target.files?.[0])}
                />
              </label>
            )}
          </div>
        )}

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={submitting || uploading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>
              {submitting
                ? 'Mengirim...'
                : previewMode
                  ? 'Uji Kirim (Pratinjau)'
                  : 'Kirim Saran'}
            </span>
          </button>
        </div>
      </form>
    );
  }
);

DynamicSaranForm.displayName = 'DynamicSaranForm';
