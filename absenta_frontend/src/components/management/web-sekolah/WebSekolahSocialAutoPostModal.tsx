import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Share2,
  X,
  CheckCircle2,
  XCircle,
  KeyRound,
  Save,
  RefreshCw,
  Info,
  BookOpen,
  Settings2,
  ExternalLink,
  Copy,
  Check,
  ArrowLeft,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { publicPortalApi, type SocialConnectionTestResult } from '@/api/public-portal.api';

interface WebSekolahSocialAutoPostModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const META_PERMISSIONS = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
];

export const WebSekolahSocialAutoPostModal: React.FC<WebSekolahSocialAutoPostModalProps> = ({
  isOpen,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'config' | 'guide'>('config');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [autoOnApprove, setAutoOnApprove] = useState(true);
  const [fbPageId, setFbPageId] = useState('');
  const [igAccountId, setIgAccountId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [defaultHashtags, setDefaultHashtags] = useState('#BeritaSekolah #InfoSekolah');
  const [testResult, setTestResult] = useState<SocialConnectionTestResult | null>(null);

  const handleCopy = (text: string, key: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`${label} disalin ke clipboard`);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const { data: cfgRes, isLoading } = useQuery({
    queryKey: ['web-sekolah-social-config'],
    queryFn: () => publicPortalApi.getSocialConfig(),
    enabled: isOpen,
  });

  useEffect(() => {
    const cfg = cfgRes?.data;
    if (!cfg) return;
    setEnabled(Boolean(cfg.enabled));
    setAutoOnApprove(cfg.auto_on_approve !== false);
    setFbPageId(cfg.fb_page_id || '');
    setIgAccountId(cfg.ig_account_id || '');
    setDefaultHashtags(cfg.default_hashtags || '#BeritaSekolah #InfoSekolah');
    setAccessToken('');
  }, [cfgRes]);

  const saveMutation = useMutation({
    mutationFn: () =>
      publicPortalApi.saveSocialConfig({
        enabled,
        auto_on_approve: autoOnApprove,
        fb_page_id: fbPageId.trim(),
        ig_account_id: igAccountId.trim(),
        access_token: accessToken.trim() || undefined,
        default_hashtags: defaultHashtags.trim(),
      }),
    onSuccess: (res) => {
      toast.success(res?.message || 'Pengaturan Auto-Post tersimpan');
      setAccessToken('');
      queryClient.invalidateQueries({ queryKey: ['web-sekolah-social-config'] });
    },
    onError: (err: any) => toast.error(err?.message || 'Gagal menyimpan pengaturan'),
  });

  const testMutation = useMutation({
    mutationFn: () => publicPortalApi.testSocialConnection(),
    onSuccess: (res) => {
      setTestResult(res?.data || null);
      if (res?.data?.facebook?.connected || res?.data?.instagram?.connected) {
        toast.success('Koneksi Meta Graph API berhasil terverifikasi');
      } else {
        toast.error('Koneksi gagal — periksa kembali ID atau Access Token');
      }
    },
    onError: (err: any) => toast.error(err?.message || 'Gagal menguji koneksi Meta'),
  });

  if (!isOpen) return null;

  const hasSavedToken = Boolean(cfgRes?.data?.has_access_token);
  const maskedToken = cfgRes?.data?.access_token_masked || '';
  const cleanPageId = fbPageId.trim() || '{FACEBOOK_PAGE_ID}';
  const cleanToken = accessToken.trim() || '{ACCESS_TOKEN}';
  const igLookupUrl = `https://graph.facebook.com/v21.0/${cleanPageId}?fields=instagram_business_account&access_token=${cleanToken}`;
  const isIgLookupReady = Boolean(fbPageId.trim() && accessToken.trim());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-sky-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold">Auto-Post Facebook &amp; Instagram (Meta Graph API)</h3>
              <p className="text-[11px] text-slate-300">
                Berita yang di-ACC Humas otomatis diposting ke Facebook Page &amp; Instagram Business sekolah.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-2.5 pb-0 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'config'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Konfigurasi API
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'guide'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Panduan Cara Mendapatkan ID &amp; Token
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'guide' ? (
            <div className="space-y-4 text-xs text-slate-700 dark:text-slate-200">
              {/* Tahap 0 */}
              <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 space-y-1.5">
                <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  Tahap 0 — Syarat Wajib Sebelum Mulai (100% Gratis)
                </p>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-900/90 dark:text-amber-200/90">
                  <li>Sekolah sudah memiliki <strong>Facebook Page (Halaman)</strong> resmi (bukan profil pribadi).</li>
                  <li>Akun Instagram sekolah sudah bertipe <strong>Akun Profesional (Business / Creator)</strong> dan <strong>ditautkan ke Facebook Page</strong> tersebut (Pengaturan IG → Pusat Akun → Halaman Facebook).</li>
                  <li>Akun Facebook admin sudah memiliki <strong>Meta Business Portfolio</strong> di Meta Business Settings.</li>
                </ul>
              </div>

              {/* Tahap 1 */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">1</span>
                    Cara Mendapatkan Facebook Page ID
                  </h4>
                  <a
                    href="https://business.facebook.com/settings"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold hover:bg-blue-100"
                  >
                    Buka Business Settings
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <ol className="list-decimal pl-5 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <li>Buka <strong>Meta Business Settings</strong> → menu kiri pilih <strong>Akun (Accounts)</strong> → <strong>Halaman (Pages)</strong>.</li>
                  <li>Klik nama <strong>Facebook Page sekolah</strong> Anda.</li>
                  <li>Di bagian atas tepat di bawah nama halaman, salin deretan angka <strong>ID</strong> (contoh: <code>109876543210123</code>).</li>
                  <li>Tempel ke kolom <strong>Facebook Page ID</strong> di tab Konfigurasi.</li>
                </ol>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Alternatif cepat: buka Facebook Page sekolah → tab <strong>Tentang (About)</strong> → <strong>Transparansi Halaman (Page Transparency)</strong> → salin <strong>ID Halaman</strong>.
                </p>
              </div>

              {/* Tahap 2 */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">2</span>
                    Membuat System User Access Token Permanen (EAA...)
                  </h4>
                  <a
                    href="https://developers.facebook.com/apps"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold hover:bg-indigo-100"
                  >
                    Buka Meta Developers
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-0.5">A. Buat Aplikasi Meta (Sekali Saja)</p>
                    <ol className="list-decimal pl-5 space-y-0.5">
                      <li>Buka <strong>Meta Developers</strong> → klik <strong>Create App</strong> → pilih <strong>Other (Lainnya)</strong> → pilih tipe <strong>Business (Bisnis)</strong>.</li>
                      <li>Beri nama aplikasi (misal: <code>Absenta Auto-Post Sekolah</code>), pilih <strong>Business Portfolio</strong> sekolah → klik <strong>Create App</strong>.</li>
                    </ol>
                  </div>

                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-0.5">B. Buat System User &amp; Tetapkan Aset</p>
                    <ol className="list-decimal pl-5 space-y-0.5">
                      <li>Buka <strong>Meta Business Settings</strong> → <strong>Pengguna (Users)</strong> → <strong>Pengguna Sistem (System Users)</strong> → klik <strong>Tambahkan (Add)</strong>.</li>
                      <li>Isi nama (misal: <code>Bot Berita Absenta</code>), pilih peran <strong>Admin</strong> → buat.</li>
                      <li>Klik nama System User tersebut → klik <strong>Tetapkan Aset (Assign Assets)</strong> → berikan <strong>Kontrol Penuh (Full Control)</strong> pada 3 aset: <strong>Halaman (Pages)</strong> sekolah, <strong>Akun Instagram</strong> sekolah, dan <strong>Aplikasi</strong> yang baru dibuat → Simpan.</li>
                    </ol>
                  </div>

                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">C. Generate Token Permanen (Tidak Kedaluwarsa)</p>
                    <ol className="list-decimal pl-5 space-y-1">
                      <li>Klik <strong>Buat Token Baru (Generate New Token)</strong> → pilih aplikasi sekolah Anda.</li>
                      <li>Pada masa berlaku token (<em>Token Expiration</em>), pilih <strong>Tidak Pernah (Never)</strong>.</li>
                      <li>
                        Centang <strong>5 izin (permissions)</strong> wajib berikut:
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {META_PERMISSIONS.map((perm) => (
                            <span
                              key={perm}
                              className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                            >
                              {perm}
                            </span>
                          ))}
                        </div>
                      </li>
                      <li>Klik <strong>Generate Token</strong> → salin kode panjang berawalan <code>EAA...</code> lalu tempel ke kolom <strong>Access Token</strong>.</li>
                    </ol>
                  </div>
                </div>
              </div>

              {/* Tahap 3 */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2">
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">3</span>
                  Cara Mendapatkan Instagram Business Account ID
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  ID Instagram untuk Graph API (17 digit, biasanya diawali <code>1784...</code>) berbeda dengan ID biasa. Cara paling akurat: isi dulu <strong>Facebook Page ID</strong> dan <strong>Access Token</strong> di tab Konfigurasi, lalu buka URL otomatis berikut di browser:
                </p>

                <div className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[10px] break-all leading-relaxed border border-slate-700">
                  {igLookupUrl}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleCopy(igLookupUrl, 'ig-url', 'URL Cek IG ID')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedKey === 'ig-url' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    Salin URL
                  </button>
                  {isIgLookupReady ? (
                    <a
                      href={igLookupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                    >
                      Buka &amp; Ambil IG ID Sekarang
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Isi Page ID &amp; Token di tab Konfigurasi agar tombol buka langsung aktif.
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Di halaman JSON yang terbuka, salin angka <code>"id"</code> di dalam blok <code>"instagram_business_account"</code> (contoh: <code>17841400123456789</code>) lalu tempel ke kolom <strong>Instagram Business Account ID</strong>.
                </p>
              </div>

              {/* Tahap 4 */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-1.5">
                <h4 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">4</span>
                  Uji Koneksi &amp; Catatan Posting Instagram
                </h4>
                <ol className="list-decimal pl-5 space-y-1 text-[11px] text-emerald-900/90 dark:text-emerald-200/90">
                  <li>Kembali ke tab <strong>Konfigurasi API</strong>, centang <strong>Aktifkan Auto-Post FB &amp; IG</strong>, lalu klik <strong>Simpan Pengaturan</strong>.</li>
                  <li>Klik <strong>Tes Koneksi Meta</strong> untuk memverifikasi nama Facebook Page &amp; username Instagram sekolah.</li>
                  <li><strong>Wajib untuk Instagram:</strong> setiap berita harus memiliki <strong>Foto Sampul</strong> (upload langsung atau URL HTTPS publik). Tanpa foto sampul, berita hanya diposting ke Facebook Page.</li>
                </ol>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab('config')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali ke Form Konfigurasi
                </button>
              </div>
            </div>
          ) : isLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">Memuat pengaturan Meta...</div>
          ) : (
            <>
              {/* Toggle Aktif */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-white">Aktifkan Auto-Post FB &amp; IG</p>
                    <p className="text-[11px] text-slate-500">Hubungkan portal berita ke Meta Graph API</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-white">Otomatis saat Humas ACC</p>
                    <p className="text-[11px] text-slate-500">Langsung posting begitu berita disetujui</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoOnApprove}
                    onChange={(e) => setAutoOnApprove(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
              </div>

              {/* Meta Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Facebook Page ID
                  </label>
                  <input
                    type="text"
                    value={fbPageId}
                    onChange={(e) => setFbPageId(e.target.value)}
                    placeholder="Contoh: 109876543210123"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Instagram Business Account ID
                  </label>
                  <input
                    type="text"
                    value={igAccountId}
                    onChange={(e) => setIgAccountId(e.target.value)}
                    placeholder="Contoh: 17841400123456789"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <KeyRound className="w-3 h-3" />
                    Meta System User / Page Access Token
                  </label>
                  {hasSavedToken && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      Tersimpan ({maskedToken})
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder={
                    hasSavedToken
                      ? 'Biarkan kosong jika tetap memakai token tersimpan, atau tempel token baru...'
                      : 'Tempel Meta Page / System User Access Token (EAA...)...'
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Hashtag Default Sekolah
                </label>
                <input
                  type="text"
                  value={defaultHashtags}
                  onChange={(e) => setDefaultHashtags(e.target.value)}
                  placeholder="#SMKN1Plered #BeritaSekolah #VokasiKuat"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <p className="text-[11px] text-slate-400">
                  Hashtag sumber divisi (mis. #HUBIN, #KURIKULUM) &amp; link berita ditambahkan otomatis.
                </p>
              </div>

              {/* Hasil Tes Koneksi */}
              {testResult && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      {testResult.facebook.connected ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500" />
                      )}
                      <span>Facebook Page</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {testResult.facebook.connected
                        ? `Terhubung: ${testResult.facebook.name}`
                        : testResult.facebook.error || 'Belum dikonfigurasi'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      {testResult.instagram.connected ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500" />
                      )}
                      <span>Instagram Business</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {testResult.instagram.connected
                        ? `Terhubung: ${testResult.instagram.username}`
                        : testResult.instagram.error || 'Belum dikonfigurasi'}
                    </p>
                  </div>
                </div>
              )}

              {/* Panduan Ringkas + Shortcut ke Panduan Lengkap */}
              <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 text-[11px] text-sky-900 dark:text-sky-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-bold flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" />
                    Syarat Meta Graph API (Gratis)
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('guide')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3" />
                    Lihat Panduan Lengkap
                  </button>
                </div>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>Pastikan akun Instagram sekolah sudah bertipe <strong>Business/Creator</strong> dan ditautkan ke <strong>Facebook Page Sekolah</strong>.</li>
                  <li>Buat System User Token permanen di <strong>Meta Business Suite → System Users</strong> dengan 5 izin Page &amp; Instagram.</li>
                  <li>Khusus Instagram, pastikan setiap berita memiliki <strong>Foto Sampul (URL HTTPS publik)</strong> agar bisa terposting otomatis.</li>
                </ol>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            disabled={testMutation.isPending}
            onClick={() => testMutation.mutate()}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testMutation.isPending ? 'animate-spin' : ''}`} />
            Tes Koneksi Meta
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
