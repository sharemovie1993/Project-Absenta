import React from 'react';

interface WebSekolahSpeechTabProps {
  fotoKepsek: string;
  setFotoKepsek: (val: string) => void;
  sambutanKepsek: string;
  setSambutanKepsek: (val: string) => void;
  visi: string;
  setVisi: (val: string) => void;
  misi: string;
  setMisi: (val: string) => void;
}

export const WebSekolahSpeechTab: React.FC<WebSekolahSpeechTabProps> = ({
  fotoKepsek,
  setFotoKepsek,
  sambutanKepsek,
  setSambutanKepsek,
  visi,
  setVisi,
  misi,
  setMisi,
}) => {
  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
        Sambutan Kepala Sekolah &amp; Landasan Filosofis
      </h3>

      <div className="space-y-6">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">
            URL Foto Resmi Kepala Sekolah (Opsional / Cadangan):
          </label>
          <input
            type="text"
            placeholder="Otomatis menggunakan foto profil Kepala Sekolah jika tersedia"
            value={fotoKepsek}
            onChange={(e) => setFotoKepsek(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 font-mono"
          />
          <p className="text-[11px] text-slate-500">
            Portal otomatis terhubung ke foto profil Kepala Sekolah (data GTK/Jabatan Kepala Sekolah). URL ini hanya dipakai sebagai cadangan bila foto profil belum diunggah.
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Teks Sambutan Kepala Sekolah:</label>
          <textarea
            rows={5}
            placeholder="Puji dan syukur..."
            value={sambutanKepsek}
            onChange={(e) => setSambutanKepsek(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Visi Sekolah:</label>
            <textarea
              rows={4}
              value={visi}
              onChange={(e) => setVisi(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">
              Misi Sekolah (1 butir per baris):
            </label>
            <textarea
              rows={4}
              value={misi}
              onChange={(e) => setMisi(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default WebSekolahSpeechTab;
