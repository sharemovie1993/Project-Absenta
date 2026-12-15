import React, { useState, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Sparkles, CheckCircle2, Phone, User, Building2, MessageCircle, Loader2, AlertCircle, Camera, X, Download } from 'lucide-react';
import { expoApi } from '@/api/expo.api';
import { InfraErrorBoundary } from '@/components/superadmin/infra/InfraErrorBoundary';

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { response?: { data?: { message?: string } }; message?: string };
    if (e.response?.data?.message) return e.response.data.message;
    if (e.message) return e.message;
  }
  return fallback;
}

function compressSelfieImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function resolveTenantSlugFromHost(paramSlug?: string): string {
  if (paramSlug) return paramSlug;
  const host = window.location.hostname;
  const parts = host.split('.');
  if (parts.length >= 3 && !['www', 'app', 'api'].includes(parts[0])) {
    return parts[0];
  }
  return 'smkn1pld';
}

export const PublicExpoStandPage: React.FC = () => {
  const { tenantSlug: paramSlug, jurusanKey = 'umum' } = useParams<{
    tenantSlug?: string;
    jurusanKey?: string;
  }>();
  const tenantSlug = resolveTenantSlugFromHost(paramSlug);

  const [nama, setNama] = useState('');
  const [noHp, setNoHp] = useState('');
  const [asalInstansi, setAsalInstansi] = useState('');
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    nama_pengunjung: string;
    stand_name: string;
    welcome_sent: boolean;
    originalSelfieUrl?: string;
    originalSelfieFilename?: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const { data: standRes, isLoading, isError } = useQuery({
    queryKey: ['public-expo-stand', tenantSlug, jurusanKey],
    queryFn: () => expoApi.getPublicStandInfo(tenantSlug, jurusanKey),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const stand = standRes?.data;

  const submitMutation = useMutation({
    mutationFn: () =>
      expoApi.submitPublicGuest(tenantSlug, {
        jurusan_key: jurusanKey,
        jurusan_id: stand?.jurusan_id || null,
        stand_name: stand?.stand_name,
        nama_pengunjung: nama.trim(),
        no_hp: noHp.trim(),
        asal_instansi: asalInstansi.trim() || null,
        selfie_base64: selfieDataUrl || null,
      }),
    onSuccess: (res) => {
      setErrorMsg('');
      let originalSelfieUrl: string | undefined;
      let originalSelfieFilename: string | undefined;
      if (selfieFile) {
        originalSelfieUrl = URL.createObjectURL(selfieFile);
        const ext = (selfieFile.name.split('.').pop() || 'jpg').toLowerCase();
        const safeName = (res.data.nama_pengunjung || 'pengunjung').replace(/[^a-zA-Z0-9_-]/g, '_');
        originalSelfieFilename = `Selfie-Expo-${safeName}.${ext}`;
        // Auto-download foto asli langsung dari storage browser ke perangkat pengunjung
        try {
          const a = document.createElement('a');
          a.href = originalSelfieUrl;
          a.download = originalSelfieFilename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        } catch {
          // Fallback: tombol manual di layar sukses tetap tersedia
        }
      }
      setSubmittedInfo({
        ...res.data,
        originalSelfieUrl,
        originalSelfieFilename,
      });
    },
    onError: (err: unknown) => {
      setErrorMsg(extractErrorMessage(err, 'Gagal mengirim data. Periksa kembali nomor WA Anda.'));
    },
  });

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (nama.trim().length < 2) {
      setErrorMsg('Mohon isi nama lengkap Anda (minimal 2 huruf).');
      return;
    }
    const digits = noHp.replace(/\D/g, '');
    if (digits.length < 10) {
      setErrorMsg('Mohon masukkan nomor WhatsApp yang valid (contoh: 0812xxxxxxxx).');
      return;
    }
    submitMutation.mutate();
  }, [nama, noHp, submitMutation]);

  const handlePhotoChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setSelfieFile(file);
    setIsProcessingPhoto(true);
    try {
      const compressed = await compressSelfieImage(file);
      setSelfieDataUrl(compressed);
    } catch (err: unknown) {
      setSelfieFile(null);
      setErrorMsg(extractErrorMessage(err, 'Gagal memproses foto selfie.'));
    } finally {
      setIsProcessingPhoto(false);
    }
  }, []);

  const handleReset = useCallback(() => {
    if (submittedInfo?.originalSelfieUrl) {
      URL.revokeObjectURL(submittedInfo.originalSelfieUrl);
    }
    setSubmittedInfo(null);
    setNama('');
    setNoHp('');
    setAsalInstansi('');
    setSelfieFile(null);
    setSelfieDataUrl('');
  }, [submittedInfo]);

  return (
    <InfraErrorBoundary fallbackTitle="Gagal memuat halaman buku tamu Expo">
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-emerald-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-sky-600 px-6 py-6 text-white text-center space-y-2">
          {(stand?.logo_sekolah || stand?.jurusan?.logo_url) && (
            <div className="flex items-center justify-center gap-3">
              {stand?.logo_sekolah && (
                <img
                  src={stand.logo_sekolah}
                  alt={stand.nama_sekolah}
                  className="w-14 h-14 object-contain rounded-2xl bg-white p-1.5 shadow-md"
                />
              )}
              {stand?.jurusan?.logo_url && (
                <img
                  src={stand.jurusan.logo_url}
                  alt={stand.jurusan.nama}
                  className="w-14 h-14 object-contain rounded-2xl bg-white p-1.5 shadow-md"
                />
              )}
            </div>
          )}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-[11px] font-bold tracking-wide uppercase">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Buku Tamu Expo Jurusan</span>
          </div>
          <h1 className="text-lg font-extrabold leading-snug">
            {isLoading ? 'Memuat Stand...' : stand?.stand_name || 'Stand Expo Sekolah'}
          </h1>
          {stand?.nama_sekolah && (
            <p className="text-xs text-indigo-100 font-medium">{stand.nama_sekolah}</p>
          )}
        </div>

        {/* Body */}
        <div className="p-6">
          {isError ? (
            <div className="text-center py-6 space-y-2">
              <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800">Stand Expo Tidak Ditemukan</p>
              <p className="text-xs text-slate-500">
                Pastikan QR Code yang Anda pindai berasal dari panitia Expo resmi sekolah.
              </p>
            </div>
          ) : submittedInfo ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Terima Kasih, {submittedInfo.nama_pengunjung}!
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Kunjungan Anda di <strong>{submittedInfo.stand_name}</strong> sudah tercatat.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5 text-left">
                <MessageCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Cek WhatsApp Anda sekarang!</p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    {submittedInfo.welcome_sent
                      ? 'Kami baru saja mengirimkan pesan sambutan & menu feedback interaktif ke WhatsApp Anda.'
                      : 'Pesan sambutan sedang diproses oleh WA Gateway sekolah.'}
                  </p>
                </div>
              </div>
              {submittedInfo.originalSelfieUrl && (
                <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center gap-3 text-left">
                  <img
                    src={submittedInfo.originalSelfieUrl}
                    alt="Foto Selfie Asli"
                    className="w-12 h-12 rounded-xl object-cover border border-white shadow-xs shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-indigo-950">Foto Selfie Asli Tersimpan</p>
                    <p className="text-[10.5px] text-indigo-700">
                      Jika unduhan otomatis tidak muncul, ketuk tombol di samping.
                    </p>
                  </div>
                  <a
                    href={submittedInfo.originalSelfieUrl}
                    download={submittedInfo.originalSelfieFilename || 'Selfie-Expo.jpg'}
                    className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Simpan
                  </a>
                </div>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="text-xs font-bold text-indigo-600 hover:underline"
              >
                Isi untuk pengunjung lain
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-xs text-slate-500 text-center">
                Silakan isi nama dan nomor WhatsApp aktif Anda untuk mendapatkan sapaan, brosur jurusan, dan menu feedback di WhatsApp.
              </p>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Lengkap <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    aria-label="Nama Lengkap"
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nomor WhatsApp Aktif <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    aria-label="Nomor WhatsApp Aktif"
                    value={noHp}
                    onChange={(e) => setNoHp(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Asal Sekolah / Instansi <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Asal Sekolah atau Instansi"
                    value={asalInstansi}
                    onChange={(e) => setAsalInstansi(e.target.value)}
                    placeholder="Contoh: SMPN 1 Plered / Orang Tua / Umum"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Foto Selfie di Stand <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>
                <input
                  ref={selfieInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  aria-label="Unggah Foto Selfie di Stand"
                  className="hidden"
                  onChange={handlePhotoChange}
                />
                {selfieDataUrl ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50">
                    <img
                      src={selfieDataUrl}
                      alt="Preview Selfie"
                      className="w-16 h-16 rounded-xl object-cover border border-white shadow-xs shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-800">Foto Selfie Siap Dikirim</p>
                      <p className="text-[11px] text-slate-500">Akan dilampirkan ke buku tamu &amp; kenang-kenangan WA.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelfieFile(null);
                        setSelfieDataUrl('');
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Hapus Foto"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => selfieInputRef.current?.click()}
                    className="w-full h-11 px-4 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {isProcessingPhoto ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memproses foto...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4" />
                        <span>Ambil Foto Selfie di Stand</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submitMutation.isPending || isLoading}
                className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
              >
                {submitMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mengirim...</span>
                  </>
                ) : (
                  <span>Kirim &amp; Dapatkan Sambutan WA</span>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
    </InfraErrorBoundary>
  );
};

export default PublicExpoStandPage;
