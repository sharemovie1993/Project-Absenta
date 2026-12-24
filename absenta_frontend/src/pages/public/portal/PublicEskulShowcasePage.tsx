import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Building2, Check, Link2, Share2 } from 'lucide-react';
import { publicPortalApi } from '../../../api/public-portal.api';
import { resolveProfilePhotoUrl } from '../../../lib/utils';
import { buildPublicPortalPath } from '../../../utils/publicPortalUrl';
import { UniversalEskulShowcaseView } from '../../../components/academic/eskul/UniversalEskulShowcaseView';

export const PublicEskulShowcasePage: React.FC = () => {
  const { tenantSlug, eskulKey } = useParams<{ tenantSlug?: string; eskulKey: string }>();
  const navigate = useNavigate();

  // Auto-resolve tenantSlug dari custom domain atau subdomain ketika diakses via /eskul/:eskulKey
  const queryParams = new URLSearchParams(window.location.search);
  const querySlug = queryParams.get('tenant') || queryParams.get('sekolah') || queryParams.get('slug');
  const cleanHost = window.location.hostname.toLowerCase().replace(/^www\./, '');
  const isIpHost = /^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost);
  const isLocalHost = cleanHost === 'localhost' || cleanHost === '127.0.0.1';

  const resolvedSlug =
    tenantSlug ||
    querySlug ||
    (!isLocalHost && !isIpHost && !cleanHost.endsWith('.absenta.id') && cleanHost !== 'absenta.id'
      ? cleanHost
      : null) ||
    (cleanHost.endsWith('.absenta.id') ? cleanHost.split('.')[0] : null) ||
    'smkn1pld';

  const [copied, setCopied] = useState(false);

  const { data: profile } = useQuery({
    queryKey: ['public-portal-profile', resolvedSlug],
    queryFn: async () => {
      const res = await publicPortalApi.getProfile(resolvedSlug);
      return res.success ? res.data : null;
    },
    enabled: Boolean(resolvedSlug),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [eskulKey]);

  useEffect(() => {
    if (profile?.nama) {
      let decoded = eskulKey || '';
      try {
        decoded = decodeURIComponent(decoded);
      } catch {
        // ignore malformed URI
      }
      document.title = `Ekstrakurikuler ${decoded} - ${profile.nama}`;
    }
  }, [profile?.nama, eskulKey]);

  const handleBack = () => {
    navigate(buildPublicPortalPath(resolvedSlug, '#kalender'));
  };

  const handleSelectArticle = (articleSlug: string) => {
    navigate(buildPublicPortalPath(resolvedSlug, `/berita/${articleSlug}`));
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareWa = () => {
    let label = eskulKey || 'Ekstrakurikuler';
    try {
      label = decodeURIComponent(label);
    } catch {
      // ignore
    }
    const text = encodeURIComponent(
      `Lihat profil, pengurus, anggota, dan program kerja *${label}* di ${profile?.nama || 'Portal Resmi Sekolah'}:\n${window.location.href}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-hidden">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 py-3 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Portal Sekolah</span>
            </button>

            {profile && (
              <div className="hidden sm:flex items-center gap-2.5 min-w-0">
                {profile.logo_url ? (
                  <img
                    src={resolveProfilePhotoUrl(profile.logo_url)}
                    alt={profile.nama}
                    className="w-7 h-7 rounded-lg bg-white p-0.5 object-contain shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-emerald-600/20 text-emerald-300 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{profile.nama}</p>
                  <p className="text-[10px] text-slate-400 truncate">
                    {profile.npsn ? `NPSN: ${profile.npsn} • ` : ''}
                    {profile.jenjang || 'Sekolah'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleShareWa}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bagikan WA</span>
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copied ? 'Tersalin' : 'Salin Link'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {eskulKey ? (
          <UniversalEskulShowcaseView
            tenantSlug={resolvedSlug}
            eskulKey={eskulKey}
            onBack={handleBack}
            onSelectArticle={handleSelectArticle}
          />
        ) : (
          <div className="bg-white rounded-3xl p-10 text-center border border-slate-200">
            <p className="text-sm font-semibold text-slate-700">Parameter ekstrakurikuler tidak ditemukan.</p>
          </div>
        )}
      </main>
    </div>
  );
};

export default PublicEskulShowcasePage;
