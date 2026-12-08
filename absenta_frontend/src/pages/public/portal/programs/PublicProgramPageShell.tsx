import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Info,
  Sparkles,
  Medal,
  Leaf,
  Users,
  Lock,
  Share2,
  Check,
  Copy,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import type { PublicSchoolProfile } from '../../../../api/public-portal.api';
import { resolveProfilePhotoUrl } from '../../../../lib/utils';

export type PublicProgramTab = 'kaih' | 'ketarunaan' | 'ekologi' | 'eskul';

interface PublicProgramPageShellProps {
  tenantSlug: string;
  activeProgram: PublicProgramTab;
  title: string;
  subtitle: string;
  badgeText: string;
  periodLabel?: string | null;
  profile: PublicSchoolProfile | null;
  loading: boolean;
  enabled: boolean;
  hasData: boolean;
  asOf?: string | null;
  children: React.ReactNode;
}

const PROGRAM_THEMES: Record<
  PublicProgramTab,
  { glow: string; badge: string; activePill: string }
> = {
  kaih: {
    glow: 'from-indigo-600/35 via-violet-600/20 to-transparent',
    badge: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
    activePill: 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/30',
  },
  ketarunaan: {
    glow: 'from-rose-600/35 via-amber-500/20 to-transparent',
    badge: 'bg-rose-500/20 text-rose-200 border-rose-400/30',
    activePill: 'bg-rose-600 text-white shadow-lg shadow-rose-600/30',
  },
  ekologi: {
    glow: 'from-emerald-600/35 via-teal-500/20 to-transparent',
    badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30',
    activePill: 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30',
  },
  eskul: {
    glow: 'from-blue-600/35 via-cyan-500/20 to-transparent',
    badge: 'bg-sky-500/20 text-sky-200 border-sky-400/30',
    activePill: 'bg-blue-600 text-white shadow-lg shadow-blue-600/30',
  },
};

const PROGRAM_LINKS: Array<{
  id: PublicProgramTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'kaih', label: 'Program KAIH', icon: Sparkles },
  { id: 'ketarunaan', label: 'Ketarunaan', icon: Medal },
  { id: 'ekologi', label: 'Ekologi & Adiwiyata', icon: Leaf },
  { id: 'eskul', label: 'Ekstrakurikuler', icon: Users },
];

function formatAsOf(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface ProgramKpiCardProps {
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
  value: React.ReactNode;
  label: string;
  sublabel?: string;
}

export const ProgramKpiCard: React.FC<ProgramKpiCardProps> = ({
  icon: Icon,
  gradient,
  value,
  label,
  sublabel,
}) => (
  <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all p-5 flex flex-col justify-between gap-3">
    <div className="flex items-start justify-between gap-3">
      <div
        className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${gradient} text-white shadow-sm flex items-center justify-center shrink-0`}
      >
        <Icon className="w-5 h-5" />
      </div>
      {sublabel && (
        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-[10.5px] font-bold text-slate-600 truncate max-w-[140px]">
          {sublabel}
        </span>
      )}
    </div>
    <div>
      <p className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight tabular-nums leading-none">
        {value}
      </p>
      <p className="text-xs font-semibold text-slate-500 mt-1.5">{label}</p>
    </div>
  </div>
);

export interface ProgramChartCardProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  rightSlot?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export const ProgramChartCard: React.FC<ProgramChartCardProps> = ({
  title,
  subtitle,
  icon: Icon,
  iconColor = 'bg-blue-50 text-blue-600',
  rightSlot,
  className = '',
  children,
}) => (
  <div
    className={`bg-white rounded-3xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow p-5 sm:p-6 ${className}`}
  >
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100">
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconColor}`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold text-slate-900 tracking-tight truncate">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
    {children}
  </div>
);

export const PublicProgramPageShell: React.FC<PublicProgramPageShellProps> = ({
  tenantSlug,
  activeProgram,
  title,
  subtitle,
  badgeText,
  periodLabel,
  profile,
  loading,
  enabled,
  hasData,
  asOf,
  children,
}) => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const theme = PROGRAM_THEMES[activeProgram];
  const rawHeroImage = profile?.web_config?.hero_images?.[0];
  const heroImage = rawHeroImage
    ? resolveProfilePhotoUrl(rawHeroImage)
    : 'https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=1600&q=80';

  const handleCopy = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareWa = () => {
    const text = encodeURIComponent(
      `*${title} — ${profile?.nama || 'Portal Sekolah'}*\nLihat statistik publik resminya di:\n${window.location.href}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased flex flex-col">
      {/* Top Institutional Navigation Bar */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-white/10 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate(`/portal/${tenantSlug}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Portal Sekolah</span>
            </button>

            {profile && (
              <div className="flex items-center gap-2.5 min-w-0">
                {profile.logo_url ? (
                  <img
                    src={resolveProfilePhotoUrl(profile.logo_url)}
                    alt={profile.nama}
                    className="w-7 h-7 rounded-lg object-contain bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-xs font-black text-white shrink-0">
                    {profile.nama.charAt(0)}
                  </div>
                )}
                <div className="min-w-0 hidden md:block">
                  <p className="text-xs font-bold text-white truncate leading-tight">{profile.nama}</p>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    NPSN: {profile.npsn || '-'} • {profile.jenjang}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleShareWa}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bagikan WA</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copied ? 'Tersalin' : 'Salin Link'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Atmospheric Dark Hero Banner */}
      <section className="relative bg-slate-950 text-white overflow-hidden pb-20 pt-10 sm:pt-12">
        <div className="absolute inset-0 z-0">
          <img
            src={heroImage}
            alt={profile?.nama || 'Sekolah'}
            className="w-full h-full object-cover opacity-20 scale-105 filter blur-[2px]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/70 via-slate-950/85 to-slate-950" />
          <div className={`absolute inset-0 bg-gradient-to-tr ${theme.glow}`} />
        </div>

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${theme.badge}`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {badgeText}
              </span>
              {periodLabel && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 border border-white/10 text-slate-200">
                  <Calendar className="w-3.5 h-3.5 text-slate-300" />
                  {periodLabel}
                </span>
              )}
            </div>

            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              {title}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Program Switcher Pills inside Hero */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {PROGRAM_LINKS?.map((item) => {
              const Icon = item.icon;
              const active = item.id === activeProgram;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(`/portal/${tenantSlug}/program/${item.id}`)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
                    active
                      ? `${theme.activePill} border-transparent`
                      : 'bg-white/10 hover:bg-white/15 text-slate-200 border-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Content (Elevated Overlap over Hero) */}
      <main className="relative z-20 -mt-12 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pb-16 space-y-6">
        {loading ? (
          <div className="space-y-5 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4]?.map((n) => (
                <div key={n} className="h-32 rounded-3xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
                  <div className="w-11 h-11 rounded-2xl bg-slate-200" />
                  <div className="h-6 w-20 rounded-lg bg-slate-200" />
                  <div className="h-3 w-28 rounded bg-slate-100" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="h-72 rounded-3xl bg-white border border-slate-200 shadow-sm" />
              <div className="h-72 rounded-3xl bg-white border border-slate-200 shadow-sm" />
            </div>
          </div>
        ) : !enabled ? (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-12 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900">Halaman Belum Dipublikasikan</h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                Sekolah belum mengaktifkan publikasi statistik untuk program ini melalui menu CMS Web Sekolah.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/portal/${tenantSlug}`)}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Kembali ke Beranda Sekolah
            </button>
          </div>
        ) : !hasData ? (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-12 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <Info className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">Data Statistik Belum Memadai</h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Data pada periode berjalan belum tersedia atau jumlah sampel masih di bawah ambang privasi minimum.
            </p>
          </div>
        ) : (
          <>
            {children}

            <div className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-500 shadow-2xs">
              <ShieldCheck className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
              <span>
                <strong className="text-slate-700">Privasi Terjaga:</strong> Seluruh angka bersifat agregat tanpa
                memuat nama siswa, guru, maupun kelas tertentu
                {asOf ? ` • diperbarui otomatis per ${formatAsOf(asOf)}` : ''}.
              </span>
            </div>
          </>
        )}
      </main>

      {/* Compact Institutional Footer */}
      <footer className="bg-slate-950 text-slate-400 border-t border-slate-900 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="font-bold text-white">{profile?.nama || 'Portal Resmi Sekolah'}</span>
            <span>•</span>
            <span>Transparansi Data Terintegrasi Absenta</span>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/portal/${tenantSlug}`)}
            className="text-blue-400 hover:text-blue-300 font-bold cursor-pointer"
          >
            Kembali ke Beranda Portal →
          </button>
        </div>
      </footer>
    </div>
  );
};
