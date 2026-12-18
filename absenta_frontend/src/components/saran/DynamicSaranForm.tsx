import React, { useState, useEffect } from 'react';
import {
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
  type SaranKotakPublic,
  type SaranSubmitReceipt,
} from '@/api/saran.api';
import { resolveProfilePhotoUrl } from '@/lib/utils';

export interface DynamicSaranFormProps {
  kotak: SaranKotakPublic;
  mode: 'auth' | 'parent' | 'public';
  tenantSlug?: string;
  onSubmitted?: (receipt: SaranSubmitReceipt) => void;
}

export const DynamicSaranForm: React.FC<DynamicSaranFormProps> = React.memo(
  ({ kotak, mode, tenantSlug, onSubmitted }) => {
    const [kategoriId, setKategoriId] = useState<string>('');
    const [judul, setJudul] = useState('');
    const [isi, setIsi] = useState('');
    const [jawaban, setJawaban] = useState<Record<string, string | number>>({});
    const [isAnonim, setIsAnonim] = useState<boolean>(kotak.mode_anonim === 'WAJIB_ANONIM');
    const [namaPengirim, setNamaPengirim] = useState('');
    const [kontakPengirim, setKontakPengirim] = useState('');
    const [lampiranUrl, setLampiranUrl] = useState('');
    const [uploading, setUploading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [receipt, setReceipt] = useState<SaranSubmitReceipt | null>(null);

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

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const effectiveAnonim =
        kotak.mode_anonim === 'WAJIB_ANONIM'
          ? true
          : kotak.mode_anonim === 'WAJIB_IDENTITAS'
          ? false
          : isAnonim;

      if (!isi.trim() && Object.keys(jawaban).length === 0) {
        toast.error('Mohon tuliskan isi saran atau lengkapi formulir.');
        return;
      }

      if (!effectiveAnonim && mode === 'public' && !namaPengirim.trim()) {
        toast.error('Mohon isi nama pengirim.');
        return;
      }

      setSubmitting(true);
      try {
        const payload = {
          kategori_id: kategoriId || undefined,
          judul: judul.trim() || undefined,
          isi: isi.trim() || undefined,
          jawaban: Object.keys(jawaban).length > 0 ? jawaban : undefined,
          is_anonim: effectiveAnonim,
          nama_pengirim: effectiveAnonim ? undefined : namaPengirim.trim() || undefined,
          kontak_pengirim: effectiveAnonim ? undefined : kontakPengirim.trim() || undefined,
          lampiran_url: kotak.izinkan_lampiran && lampiranUrl ? lampiranUrl : undefined,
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

        {/* Identitas Pengirim (untuk mode publik atau kontak notif saat tidak anonim) */}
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
            placeholder="Ringkasan topik saran Anda"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Isi Saran */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Isi Saran / Masukan / Aspirasi <span className="text-rose-500">*</span>
          </label>
          <textarea
            value={isi}
            onChange={(e) => setIsi(e.target.value)}
            rows={4}
            maxLength={3500}
            placeholder="Tuliskan saran, keluhan, atau ide perbaikan secara jelas dan konstruktif..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Field Formulir Dinamis */}
        {kotak.form_schema && kotak.form_schema.length > 0 && (
          <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pertanyaan Tambahan
            </div>
            {kotak.form_schema?.map((field) => {
              const val = jawaban[field.key];
              return (
                <div key={field.key}>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {field.label}
                    {field.required && <span className="text-rose-500 ml-0.5">*</span>}
                  </label>

                  {field.type === 'TEXTAREA' ? (
                    <textarea
                      rows={3}
                      required={Boolean(field.required)}
                      value={String(val ?? '')}
                      onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  ) : field.type === 'SELECT' ? (
                    <select
                      required={Boolean(field.required)}
                      value={String(val ?? '')}
                      onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">-- Pilih --</option>
                      {field.options?.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'RATING' ? (
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5]?.map((star) => {
                        const active = Number(val ?? 0) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setJawaban((p) => ({ ...p, [field.key]: star }))}
                            className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer transition-colors"
                            aria-label={`${star} bintang`}
                          >
                            <Star
                              className={`w-5 h-5 ${
                                active
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                      {Number(val ?? 0) > 0 && (
                        <span className="text-xs font-semibold text-amber-600 ml-1">
                          {val} / 5
                        </span>
                      )}
                    </div>
                  ) : field.type === 'NUMBER' ? (
                    <input
                      type="number"
                      required={Boolean(field.required)}
                      value={val ?? ''}
                      onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  ) : (
                    <input
                      type="text"
                      required={Boolean(field.required)}
                      value={String(val ?? '')}
                      onChange={(e) => setJawaban((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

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
            <span>{submitting ? 'Mengirim...' : 'Kirim Saran'}</span>
          </button>
        </div>
      </form>
    );
  }
);

DynamicSaranForm.displayName = 'DynamicSaranForm';
