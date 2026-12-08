import React from 'react';

interface WebSekolahBrandingTabProps {
  themeColor: string;
  setThemeColor: (val: string) => void;
  heroTitle: string;
  setHeroTitle: (val: string) => void;
  heroSubtitle: string;
  setHeroSubtitle: (val: string) => void;
  heroImages: string;
  setHeroImages: (val: string) => void;
}

export const WebSekolahBrandingTab: React.FC<WebSekolahBrandingTabProps> = ({
  themeColor,
  setThemeColor,
  heroTitle,
  setHeroTitle,
  heroSubtitle,
  setHeroSubtitle,
  heroImages,
  setHeroImages,
}) => {
  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
        Identitas Visual &amp; Hero Banner
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Warna Aksen Utama Web:</label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={themeColor}
              onChange={(e) => setThemeColor(e.target.value)}
              className="w-10 h-10 rounded-xl cursor-pointer border border-slate-200"
            />
            <input
              type="text"
              value={themeColor}
              onChange={(e) => setThemeColor(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Judul Utama Hero (Headline):</label>
          <input
            type="text"
            placeholder="Contoh: Selamat Datang di SMKN 1 Plered"
            value={heroTitle}
            onChange={(e) => setHeroTitle(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 font-semibold focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="col-span-full space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Subjudul Hero (Tagline):</label>
          <textarea
            rows={2}
            placeholder="Deskripsi singkat atau slogan sekolah..."
            value={heroSubtitle}
            onChange={(e) => setHeroSubtitle(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="col-span-full space-y-1.5">
          <label className="text-xs font-bold text-slate-700">
            Tautan Gambar Hero Banner (1 URL per baris):
          </label>
          <textarea
            rows={3}
            placeholder="https://images.unsplash.com/photo-..."
            value={heroImages}
            onChange={(e) => setHeroImages(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-700 focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
    </div>
  );
};

export default WebSekolahBrandingTab;
