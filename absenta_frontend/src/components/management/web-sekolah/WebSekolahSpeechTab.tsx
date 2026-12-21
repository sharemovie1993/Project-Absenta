import React, { useMemo } from 'react';
import { Editor } from '@tinymce/tinymce-react';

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

function normalizePlainTextToHtml(raw: string): string {
  if (!raw) return '';
  if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
  return raw
    .split(/\r?\n\r?\n/)
    .map((p) => `<p>${p.replace(/\r?\n/g, '<br/>')}</p>`)
    .join('');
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
  const editorValue = useMemo(() => normalizePlainTextToHtml(sambutanKepsek), [sambutanKepsek]);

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
          <div className="rounded-xl overflow-hidden border border-slate-200">
            <Editor
              tinymceScriptSrc="https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.2/tinymce.min.js"
              value={editorValue}
              onEditorChange={(content) => setSambutanKepsek(content)}
              init={{
                height: 360,
                menubar: false,
                promotion: false,
                branding: false,
                plugins: 'lists link autoresize',
                toolbar:
                  'undo redo | blocks | bold italic underline | alignleft aligncenter alignright alignjustify | bullist numlist | link removeformat',
                content_style:
                  'body { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 14px; line-height: 1.65; color: #334155; padding: 8px 12px; } p { margin: 0 0 10px 0; }',
                placeholder: 'Assalamu’alaikum Warahmatullahi Wabarakatuh...',
              }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Gunakan toolbar di atas untuk mengatur paragraf, cetak tebal/miring, rata kiri-kanan, atau daftar poin layaknya editor web.
          </p>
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
