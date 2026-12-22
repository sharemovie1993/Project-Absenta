import React, { useState, useRef, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Editor } from '@tinymce/tinymce-react';
import toast from 'react-hot-toast';
import {
  X,
  Plus,
  Save,
  Trash2,
  FileText,
  Sparkles,
  Copy,
  Printer,
  Search,
  CheckCircle2,
  Code2,
} from 'lucide-react';
import { correspondenceApi, type TemplateSurat } from '@/api/correspondence.api';
import { PrintHeader } from '@/components/ui/PrintHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import useConfirm from '@/hooks/useConfirm';
import { SuratKeluarPrintModal } from './SuratKeluarPrintModal';

interface SuratKeluarTemplateManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTemplateId?: string | null;
}

const TEMPLATE_CATEGORIES = [
  { value: 'Undangan', label: 'Undangan' },
  { value: 'Pemberitahuan', label: 'Pemberitahuan' },
  { value: 'Edaran', label: 'Edaran' },
  { value: 'Surat Tugas', label: 'Surat Tugas' },
  { value: 'Kepegawaian', label: 'Kepegawaian' },
  { value: 'Kesiswaan', label: 'Kesiswaan' },
  { value: 'Akademik', label: 'Akademik' },
  { value: 'Hubin', label: 'Hubin' },
  { value: 'Sarpras', label: 'Sarpras' },
  { value: 'SK', label: 'Surat Keputusan (SK)' },
  { value: 'Umum', label: 'Umum' },
];

const QUICK_VARIABLES = [
  { key: 'nomor_surat', label: 'Nomor Surat' },
  { key: 'tanggal', label: 'Tanggal Surat' },
  { key: 'nama_sekolah', label: 'Nama Sekolah' },
  { key: 'kepala_sekolah', label: 'Kepala Sekolah' },
  { key: 'nip_kepala', label: 'NIP Kepsek' },
  { key: 'tahun_ajaran', label: 'Tahun Ajaran' },
  { key: 'nama_siswa', label: 'Nama Siswa' },
  { key: 'nis', label: 'NIS' },
  { key: 'kelas', label: 'Kelas' },
  { key: 'jurusan', label: 'Jurusan' },
  { key: 'nama_ortu', label: 'Orang Tua/Wali' },
  { key: 'nama_guru', label: 'Nama Guru/Kuasa' },
  { key: 'nik_guru', label: 'NIK Guru' },
  { key: 'nip_guru', label: 'NIP Guru' },
  { key: 'jabatan_guru', label: 'Jabatan Guru' },
  { key: 'no_hp_guru', label: 'No. HP Guru' },
  { key: 'email_guru', label: 'Email Guru' },
  { key: 'nama_domain', label: 'Domain Sekolah' },
  { key: 'alamat_sekolah', label: 'Alamat Sekolah' },
];

function plainTextToHtmlIfNeeded(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;
  return trimmed
    .split(/\r?\n\r?\n/)
    .map((p) => `<p>${p.replace(/\r?\n/g, '<br/>')}</p>`)
    .join('');
}

function extractVariables(html: string): string[] {
  const matches = html.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g) || [];
  const unique = new Set<string>();
  matches.forEach((m) => {
    const key = m.replace(/\{\{|\}\}/g, '').trim();
    if (key) unique.add(key);
  });
  return Array.from(unique);
}

export const SuratKeluarTemplateManagerModal: React.FC<SuratKeluarTemplateManagerModalProps> = ({
  isOpen,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const editorRef = useRef<any>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [namaTemplate, setNamaTemplate] = useState('');
  const [kategori, setKategori] = useState('Umum');
  const [isiTemplate, setIsiTemplate] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const { data: templatesRes, isLoading, refetch } = useQuery({
    queryKey: ['correspondence-templates-manager'],
    queryFn: () => correspondenceApi.getTemplates(),
    enabled: isOpen,
    staleTime: 30_000,
  });

  const templates: TemplateSurat[] = useMemo(() => {
    const rawTop = templatesRes as unknown;
    const inner = rawTop && typeof rawTop === 'object' && 'data' in rawTop
      ? (rawTop as { data: unknown }).data
      : rawTop;
    if (Array.isArray(inner)) return inner as TemplateSurat[];
    if (inner && typeof inner === 'object' && Array.isArray((inner as { list?: TemplateSurat[] }).list)) {
      return (inner as { list: TemplateSurat[] }).list;
    }
    return [];
  }, [templatesRes]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        (t.nama_template || '').toLowerCase().includes(q) ||
        (t.kategori || '').toLowerCase().includes(q)
    );
  }, [templates, searchQuery]);

  const invalidateAllTemplates = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['correspondence-templates-manager'] }),
      queryClient.invalidateQueries({ queryKey: ['correspondence-templates-active'] }),
      queryClient.invalidateQueries({ queryKey: ['correspondence-templates'] }),
    ]);
    await refetch();
  };

  const seedMutation = useMutation({
    mutationFn: () => correspondenceApi.seedDefaultTemplates(),
    onSuccess: async (res) => {
      toast.success(res.message || 'Bank template bawaan berhasil disinkronkan.');
      await invalidateAllTemplates();
    },
    onError: () => toast.error('Gagal memuat template bawaan'),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        nama_template: namaTemplate.trim(),
        kategori: kategori || 'Umum',
        isi_template: isiTemplate,
        variabel_list: extractVariables(isiTemplate),
        is_active: true,
      };
      if (selectedId) {
        return correspondenceApi.updateTemplate(selectedId, payload);
      }
      return correspondenceApi.createTemplate(payload);
    },
    onSuccess: async (res) => {
      toast.success(selectedId ? 'Redaksi template berhasil diperbarui!' : 'Template surat baru berhasil disimpan!');
      if (!selectedId && res?.data?.id) {
        setSelectedId(res.data.id);
      }
      await invalidateAllTemplates();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan template surat');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => correspondenceApi.deleteTemplate(id),
    onSuccess: async () => {
      toast.success('Template surat dihapus');
      handleNewTemplate();
      await invalidateAllTemplates();
    },
    onError: () => toast.error('Gagal menghapus template surat'),
  });

  const handleSelectTemplate = (tmpl: TemplateSurat) => {
    setSelectedId(tmpl.id);
    setNamaTemplate(tmpl.nama_template || '');
    setKategori(tmpl.kategori || 'Umum');
    setIsiTemplate(plainTextToHtmlIfNeeded(tmpl.isi_template || ''));
  };

  const handleNewTemplate = () => {
    setSelectedId(null);
    setNamaTemplate('');
    setKategori('Umum');
    setIsiTemplate(
      `<p>Nomor : {{nomor_surat}}<br/>Lampiran : -<br/>Perihal : [Isi Perihal Surat]</p><p>Kepada Yth.<br/>[Tujuan Surat]<br/>di Tempat</p><p>Dengan hormat,</p><p>[Tulis redaksi isi surat resmi di sini...]</p><p>Demikian surat ini kami sampaikan. Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.</p><p style="text-align:right;">{{tanggal}}<br/>Kepala {{nama_sekolah}},<br/><br/><br/><strong>{{kepala_sekolah}}</strong><br/>NIP. {{nip_kepala}}</p>`
    );
  };

  const handleDuplicate = () => {
    if (!namaTemplate.trim()) return;
    setSelectedId(null);
    setNamaTemplate(`${namaTemplate.trim()} (Salinan)`);
    toast.success('Template diduplikasi — silakan ubah nama & redaksi lalu simpan.');
  };

  const handleDeleteCurrent = async () => {
    if (!selectedId) return;
    const ok = await confirm({
      title: 'Hapus Template Surat',
      description: `Hapus template "${namaTemplate}"? Surat keluar yang sudah dibuat sebelumnya tidak akan terpengaruh.`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (!ok) return;
    await deleteMutation.mutateAsync(selectedId);
  };

  const insertVariable = (key: string) => {
    const token = `{{${key}}}`;
    if (editorRef.current) {
      editorRef.current.insertContent(token);
      editorRef.current.focus();
    } else {
      setIsiTemplate((prev) => `${prev}${token}`);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (namaTemplate.trim().length < 3) {
      toast.error('Nama template minimal 3 karakter.');
      return;
    }
    if (isiTemplate.replace(/<[^>]*>/g, '').trim().length < 10) {
      toast.error('Redaksi isi template minimal 10 karakter.');
      return;
    }
    saveMutation.mutate();
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-100 dark:bg-slate-950 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 dark:text-white truncate">
                Kelola &amp; Edit Redaksi Template Surat Keluar
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Kop surat otomatis memakai standar Universal Document Printing — Anda cukup mengedit redaksi isi surat.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreviewOpen(true)}
              disabled={!isiTemplate.trim()}
              className="gap-1.5 text-xs font-bold"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Pratinjau Cetak</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={handleSubmit}
              className="gap-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saveMutation.isPending ? 'Menyimpan...' : selectedId ? 'Simpan Perubahan' : 'Simpan Template Baru'}</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body: Left Template List + Right A4 Kop & Redaksi Editor */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Sidebar: Template List */}
          <aside className="w-full lg:w-[320px] xl:w-[350px] bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 max-h-[34vh] lg:max-h-none">
            <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleNewTemplate}
                  className="flex-1 gap-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Template Baru
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={seedMutation.isPending}
                  onClick={() => seedMutation.mutate()}
                  className="gap-1 text-xs font-bold"
                  title="Sinkronkan bank template bawaan sistem"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  Bawaan
                </Button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau kategori template..."
                  className="w-full h-9 pl-8 pr-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {isLoading ? (
                <div className="p-6 text-center text-xs text-slate-400">Memuat bank template...</div>
              ) : filteredTemplates.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-slate-500">Belum ada template surat.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => seedMutation.mutate()}
                    className="text-xs"
                  >
                    Muat Template Bawaan
                  </Button>
                </div>
              ) : (
                filteredTemplates.map((tmpl) => {
                  const isSelected = selectedId === tmpl.id;
                  return (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tmpl)}
                      className={`w-full text-left p-3 rounded-xl border transition ${
                        isSelected
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700 shadow-2xs'
                          : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">
                          {tmpl.nama_template}
                        </div>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                          {tmpl.kategori || 'Umum'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Workspace: Metadata + Variable Chips + A4 Kop & Redaksi Editor */}
          <section className="flex-1 flex flex-col overflow-hidden">
            {/* Compact Metadata & Variable Toolbar */}
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 space-y-3 shrink-0">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6 space-y-1">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Nama Template Surat
                  </Label>
                  <Input
                    value={namaTemplate}
                    onChange={(e) => setNamaTemplate(e.target.value)}
                    placeholder="Contoh: Surat Permohonan Domain .sch.id / Surat Undangan Rapat"
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Kategori
                  </Label>
                  <SearchableSelect
                    id="template_kategori"
                    aria-label="Kategori Template"
                    value={kategori}
                    onValueChange={setKategori}
                    options={TEMPLATE_CATEGORIES}
                    placeholder="Pilih Kategori..."
                  />
                </div>
                <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                  {selectedId && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleDuplicate}
                        className="gap-1 text-xs"
                        title="Duplikat template ini"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Duplikat
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleDeleteCurrent}
                        className="gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                        title="Hapus template ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Variable Insertion Chips */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
                  <Code2 className="w-3 h-3 text-emerald-600" />
                  Sisip Variabel:
                </span>
                {QUICK_VARIABLES.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => insertVariable(v.key)}
                    className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 transition cursor-pointer"
                    title={`Sisipkan {{${v.key}}}`}
                  >
                    + {v.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live A4 Canvas with Universal Document Printing Kop Surat (locked) + Editable Redaksi */}
            <div className="flex-1 overflow-y-auto bg-slate-200/80 dark:bg-slate-950 p-4 sm:p-6">
              <div className="w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white text-slate-900 shadow-xl rounded-sm overflow-hidden flex flex-col border border-slate-300">
                {/* Locked Kop Surat from Universal Document Printing */}
                <div className="px-6 sm:px-[22mm] pt-6 sm:pt-[14mm] pb-2 bg-white select-none relative group">
                  <div className="absolute top-2 right-3 px-2 py-0.5 rounded-full bg-slate-100 text-[9px] font-bold text-slate-500 uppercase tracking-wider">
                    Kop Bawaan Universal Document Printing
                  </div>
                  <PrintHeader variant="portrait" />
                </div>

                {/* Editable Redaksi Body */}
                <div className="flex-1">
                  <Editor
                    tinymceScriptSrc="https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.2/tinymce.min.js"
                    onInit={(_evt, editor) => {
                      editorRef.current = editor;
                    }}
                    value={isiTemplate}
                    onEditorChange={(content) => setIsiTemplate(content)}
                    init={{
                      min_height: 680,
                      menubar: true,
                      promotion: false,
                      branding: false,
                      resize: false,
                      statusbar: true,
                      plugins: [
                        'advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview',
                        'searchreplace', 'visualblocks', 'code', 'fullscreen', 'table', 'wordcount',
                      ],
                      toolbar:
                        'undo redo | blocks fontfamily fontsize | bold italic underline strikethrough | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | table | removeformat',
                      content_style: `
                        html, body {
                          background-color: #ffffff;
                          margin: 0 !important;
                          padding: 6mm 22mm 20mm 22mm !important;
                          font-family: 'Times New Roman', Times, serif;
                          font-size: 12pt;
                          line-height: 1.55;
                          color: #0f172a;
                          box-sizing: border-box;
                        }
                        table { width: 100%; border-collapse: collapse; margin: 8px 0; }
                        table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) th,
                        table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) td { border: 1px solid #334155; padding: 6px 8px; vertical-align: top; }
                        table.surat-kv-table, table.surat-kv-table td,
                        table.surat-ttd-table, table.surat-ttd-table td,
                        table[data-borderless="true"], table[data-borderless="true"] td { border: none !important; vertical-align: top; }
                        @media (max-width: 900px) {
                          html, body { padding: 12px 16px !important; }
                        }
                      `,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* True WYSIWYG Preview Modal with Universal Kop */}
      <SuratKeluarPrintModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        document={{
          judul: namaTemplate || 'Pratinjau Template Surat',
          kategori_surat: kategori,
          isi_ringkas: isiTemplate,
        }}
      />
    </>
  );
};
