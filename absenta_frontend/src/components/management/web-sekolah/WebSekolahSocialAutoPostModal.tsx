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
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { publicPortalApi, type SocialConnectionTestResult } from '@/api/public-portal.api';

interface WebSekolahSocialAutoPostModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WebSekolahSocialAutoPostModal: React.FC<WebSekolahSocialAutoPostModalProps> = ({
  isOpen,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const [autoOnApprove, setAutoOnApprove] = useState(true);
  const [fbPageId, setFbPageId] = useState('');
  const [igAccountId, setIgAccountId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [defaultHashtags, setDefaultHashtags] = useState('#BeritaSekolah #InfoSekolah');
  const [testResult, setTestResult] = useState<SocialConnectionTestResult | null>(null);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-sky-400" />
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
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

              {/* Panduan Ringkas */}
              <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 text-[11px] text-sky-900 dark:text-sky-200 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  Syarat Meta Graph API (Gratis)
                </p>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>Pastikan akun Instagram sekolah sudah bertipe <strong>Business/Creator</strong> dan ditautkan ke <strong>Facebook Page Sekolah</strong>.</li>
                  <li>Buat System User Token di <strong>Meta Business Suite → System Users</strong> dengan izin <code>pages_manage_posts</code>, <code>instagram_basic</code>, dan <code>instagram_content_publish</code>.</li>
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
