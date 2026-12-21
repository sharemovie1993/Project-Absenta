import React, { useState } from 'react';
import { Editor } from '@tinymce/tinymce-react';
import { Newspaper, Plus, Eye, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { publicPortalApi, type PublicArticleSummary } from '../../../api/public-portal.api';

interface WebSekolahArticlesTabProps {
  tenantSlug: string;
  articles: PublicArticleSummary[];
  onReload: () => Promise<void>;
}

export const WebSekolahArticlesTab: React.FC<WebSekolahArticlesTabProps> = ({
  tenantSlug,
  articles,
  onReload,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('BERITA');
  const [cover, setCover] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [author, setAuthor] = useState('Humas Sekolah');

  const handleOpenCreate = () => {
    setEditingId(null);
    setTitle('');
    setCategory('BERITA');
    setCover('');
    setExcerpt('');
    setContent('');
    setAuthor('Humas Sekolah');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const plainContent = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!title.trim() || !plainContent) {
      toast.error('Judul dan isi warta wajib diisi');
      return;
    }

    try {
      const payload = {
        title,
        category,
        cover_image: cover || null,
        excerpt: excerpt.trim() || plainContent.substring(0, 140),
        content,
        author_name: author,
      };
      if (editingId) {
        await publicPortalApi.updateArticle(editingId, payload);
        toast.success('Warta berhasil diperbarui');
      } else {
        await publicPortalApi.createArticle(payload);
        toast.success('Warta baru berhasil diterbitkan');
      }
      setModalOpen(false);
      await onReload();
    } catch {
      toast.error('Gagal menyimpan warta');
    }
  };

  const handleDelete = async (id: string, artTitle: string) => {
    if (!window.confirm(`Hapus warta "${artTitle}" secara permanen?`)) return;
    try {
      await publicPortalApi.deleteArticle(id);
      toast.success('Warta telah dihapus');
      await onReload();
    } catch {
      toast.error('Gagal menghapus warta');
    }
  };

  return (
    <>
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Publikasi Warta, Berita &amp; Pengumuman</h3>
            <p className="text-xs text-slate-500">
              Kelola konten yang tayang pada seksi berita di website publik sekolah.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tulis Warta Baru</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {articles?.map((art) => (
            <div key={art.id} className="py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {art.cover_image ? (
                  <img
                    src={art.cover_image}
                    alt={art.title}
                    className="w-16 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                    <Newspaper className="w-6 h-6" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {art.category}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(art.published_at).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 mt-1 line-clamp-1">{art.title}</h4>
                  <p className="text-xs text-slate-500 line-clamp-1">{art.excerpt || 'Tanpa ringkasan'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`/portal/${tenantSlug}/berita/${art.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-50 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => handleDelete(art.id, art.title)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          {articles.length === 0 && (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <Newspaper className="w-8 h-8 mx-auto opacity-50" />
              <p className="text-xs font-semibold text-slate-600">Belum Ada Warta yang Ditulis</p>
              <p className="text-[11px] text-slate-400">
                Klik tombol &quot;Tulis Warta Baru&quot; di atas untuk mulai menerbitkan artikel.
              </p>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 bg-slate-950/75 backdrop-blur-sm animate-in fade-in">
          <form
            onSubmit={handleSave}
            className="relative w-full h-full max-w-none bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
          >
            {/* Compact Top Action Bar */}
            <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <Newspaper className="w-4 h-4 text-blue-400 shrink-0" />
                <h3 className="text-sm font-bold truncate">
                  {editingId ? 'Edit Warta Publik' : 'Tulis Warta Baru'}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-700 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer shadow-sm"
                >
                  {editingId ? 'Simpan Perubahan' : 'Terbitkan Warta'}
                </button>
              </div>
            </div>

            {/* Full-Width 2-Column Compact Editor Body */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Left: Title + Full-Height TinyMCE Editor */}
              <div className="lg:col-span-9 flex flex-col min-h-0 p-4 gap-3 overflow-y-auto bg-white">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 shrink-0"
                  placeholder="Judul Warta (Contoh: SMKN 1 Plered Raih Juara 1 Lomba Nasional)"
                />

                <div className="flex-1 min-h-[360px] rounded-xl overflow-hidden border border-slate-200 flex flex-col">
                  <Editor
                    tinymceScriptSrc="https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.2/tinymce.min.js"
                    value={content}
                    onEditorChange={(nextContent) => setContent(nextContent)}
                    init={{
                      height: '100%',
                      min_height: 360,
                      menubar: false,
                      promotion: false,
                      branding: false,
                      plugins: 'lists link image table',
                      toolbar:
                        'undo redo | blocks | bold italic underline strikethrough | alignleft aligncenter alignright alignjustify | bullist numlist blockquote | link image table | removeformat',
                      content_style:
                        'body { font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 14px; line-height: 1.7; color: #1e293b; padding: 12px 16px; } p { margin: 0 0 12px 0; } img { max-width: 100%; height: auto; border-radius: 8px; }',
                      placeholder: 'Tuliskan berita atau pengumuman lengkap di sini...',
                    }}
                  />
                </div>
              </div>

              {/* Right: Compact Metadata Sidebar */}
              <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/70 p-4 space-y-3.5 overflow-y-auto">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Pengaturan Publikasi
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Kategori:</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                  >
                    <option value="BERITA">BERITA</option>
                    <option value="PENGUMUMAN">PENGUMUMAN</option>
                    <option value="PRESTASI">PRESTASI</option>
                    <option value="AGENDA">AGENDA</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Nama Penulis / Redaksi:</label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">URL Gambar Sampul (Cover):</label>
                  <input
                    type="text"
                    value={cover}
                    onChange={(e) => setCover(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
                    placeholder="https://..."
                  />
                  {cover.trim() && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-white h-28">
                      <img
                        src={cover.trim()}
                        alt="Preview Sampul"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ringkasan Singkat (Excerpt):</label>
                  <textarea
                    rows={4}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 leading-relaxed"
                    placeholder="Ringkasan 1-2 kalimat untuk preview card (opsional)..."
                  />
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default WebSekolahArticlesTab;
