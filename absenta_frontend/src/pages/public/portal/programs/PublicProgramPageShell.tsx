import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Loader2,
  Info,
  Sparkles,
  Medal,
  Leaf,
  Users,
  Lock,
} from 'lucide-react';
import type { PublicSchoolProfile } from '../../../../api/public-portal.api';

export type PublicProgramTab = 'kaih' | 'ketarunaan' | 'ekologi' | 'eskul';

interface PublicProgramPageShellProps {
  tenantSlug: string;
  activeProgram: PublicProgramTab;
  title: string;
  subtitle: string;
  badgeText: string;
  profile: PublicSchoolProfile | null;
  loading: boolean;
  enabled: boolean;
  hasData: boolean;
  asOf?: string | null;
  children: React.ReactNode;
}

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

export const PublicProgramPageShell: React.FC<PublicProgramPageShellProps> = ({
  tenantSlug,
  activeProgram,
  title,
  subtitle,
  badgeText,
  profile,
  loading,
  enabled,
  hasData,
  asOf,
  children,
}) => {
  const navigate = useNavigate();
  const themeColor = profile?.web_config?.theme_color || '#2563EB';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased">
      {/* Sticky Header */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(`/portal/${tenantSlug}`)}
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Portal Sekolah</span>
          </button>

          {profile && (
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs font-bold text-slate-900 truncate">{profile.nama}</span>
            </div>
          )}
        </div>

        {/* Program Switcher */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-2.5 flex items-center gap-1.5 overflow-x-auto">
          {PROGRAM_LINKS?.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeProgram;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/portal/${tenantSlug}/program/${item.id}`)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
                style={active ? { backgroundColor: themeColor } : undefined}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="space-y-2">
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
            style={{
              color: themeColor,
              borderColor: `${themeColor}35`,
              backgroundColor: `${themeColor}12`,
            }}
          >
            {badgeText}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {title}
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">{subtitle}</p>
        </div>

        {loading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: themeColor }} />
            <p className="text-xs font-semibold text-slate-500">Memuat statistik publik...</p>
          </div>
        ) : !enabled ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Halaman Belum Dipublikasikan</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Sekolah belum menyalakan publikasi statistik untuk program ini melalui CMS Web Sekolah.
            </p>
          </div>
        ) : !hasData ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3">
            <h2 className="text-base font-bold text-slate-900">Data Statistik Belum Memadai</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Data pada periode berjalan belum tersedia atau jumlah sampel masih di bawah ambang privasi minimum.
            </p>
          </div>
        ) : (
          <>
            {children}
            <p className="flex items-start gap-2 text-[11px] text-slate-500 pt-2">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                Seluruh angka bersifat agregat tanpa identitas siswa maupun guru
                {asOf ? ` • diperbarui per ${formatAsOf(asOf)}` : ''}.
              </span>
            </p>
          </>
        )}
      </main>
    </div>
  );
};
