import React from 'react';

interface WebSekolahPpdbSocialTabProps {
  ppdbActive: boolean;
  setPpdbActive: (val: boolean) => void;
  ppdbUrl: string;
  setPpdbUrl: (val: string) => void;
  ppdbAnnouncement: string;
  setPpdbAnnouncement: (val: string) => void;
  graduationActive: boolean;
  setGraduationActive: (val: boolean) => void;
  graduationDate: string;
  setGraduationDate: (val: string) => void;
  tefaWhatsapp: string;
  setTefaWhatsapp: (val: string) => void;
  instagram: string;
  setInstagram: (val: string) => void;
  facebook: string;
  setFacebook: (val: string) => void;
  youtube: string;
  setYoutube: (val: string) => void;
  tiktok: string;
  setTiktok: (val: string) => void;
}

export const WebSekolahPpdbSocialTab: React.FC<WebSekolahPpdbSocialTabProps> = ({
  ppdbActive,
  setPpdbActive,
  ppdbUrl,
  setPpdbUrl,
  ppdbAnnouncement,
  setPpdbAnnouncement,
  graduationActive,
  setGraduationActive,
  graduationDate,
  setGraduationDate,
  tefaWhatsapp,
  setTefaWhatsapp,
  instagram,
  setInstagram,
  facebook,
  setFacebook,
  youtube,
  setYoutube,
  tiktok,
  setTiktok,
}) => {
  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
        Penerimaan Peserta Didik Baru (PPDB) &amp; Media Sosial
      </h3>

      <div className="space-y-6">
        <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-amber-900">Aktifkan Notifikasi &amp; Tombol PPDB</h4>
            <p className="text-xs text-amber-700 mt-0.5">
              Menampilkan badge pengumuman dan tombol pendaftaran di navbar web publik.
            </p>
          </div>
          <input
            type="checkbox"
            checked={ppdbActive}
            onChange={(e) => setPpdbActive(e.target.checked)}
            className="w-6 h-6 rounded cursor-pointer text-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Tautan / URL Pendaftaran PPDB:</label>
            <input
              type="text"
              placeholder="https://ppdb.jabarprov.go.id atau tautan formulir"
              value={ppdbUrl}
              onChange={(e) => setPpdbUrl(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Teks Pengumuman PPDB:</label>
            <input
              type="text"
              placeholder="Contoh: Pendaftaran Gelombang 1 Dibuka Mulai 15 Mei"
              value={ppdbAnnouncement}
              onChange={(e) => setPpdbAnnouncement(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div className="bg-blue-50 rounded-2xl p-4 border border-blue-200 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-blue-900">
                Aktifkan Portal Cek Pengumuman Kelulusan Online (Amplop Digital)
              </h4>
              <p className="text-xs text-blue-700 mt-0.5">
                Siswa tingkat akhir dapat mengecek status kelulusan dan Nomor SKL menggunakan NISN di web publik.
              </p>
            </div>
            <input
              type="checkbox"
              checked={graduationActive}
              onChange={(e) => setGraduationActive(e.target.checked)}
              className="w-6 h-6 rounded cursor-pointer text-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                Jadwal Rilis Pengumuman Kelulusan (Opsional Countdown):
              </label>
              <input
                type="datetime-local"
                value={graduationDate}
                onChange={(e) => setGraduationDate(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                Nomor WhatsApp Unit Produksi TEFA &amp; BKK (Format 628xxx):
              </label>
              <input
                type="text"
                placeholder="Contoh: 6281214002500"
                value={tefaWhatsapp}
                onChange={(e) => setTefaWhatsapp(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 font-mono"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Tautan Akun Media Sosial Resmi
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">Instagram URL:</label>
              <input
                type="text"
                placeholder="https://instagram.com/..."
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">Facebook URL:</label>
              <input
                type="text"
                placeholder="https://facebook.com/..."
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">YouTube Channel URL:</label>
              <input
                type="text"
                placeholder="https://youtube.com/@..."
                value={youtube}
                onChange={(e) => setYoutube(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">TikTok URL:</label>
              <input
                type="text"
                placeholder="https://tiktok.com/@..."
                value={tiktok}
                onChange={(e) => setTiktok(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WebSekolahPpdbSocialTab;
