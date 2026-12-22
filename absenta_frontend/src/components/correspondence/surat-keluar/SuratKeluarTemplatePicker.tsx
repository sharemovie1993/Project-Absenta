import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Sparkles, Edit3 } from 'lucide-react';
import toast from 'react-hot-toast';
import { correspondenceApi, type TemplateSurat } from '@/api/correspondence.api';
import { sekolahApi } from '@/api/academic/sekolah.api';
import { SearchableSelect } from '@/components/ui/SearchableSelect';

interface SuratKeluarTemplatePickerProps {
  onApplyTemplate: (tmpl: TemplateSurat, renderedContent: string) => void;
  onManageTemplates?: () => void;
  nomorSurat?: string;
}

export const SuratKeluarTemplatePicker: React.FC<SuratKeluarTemplatePickerProps> = ({
  onApplyTemplate,
  onManageTemplates,
  nomorSurat,
}) => {
  const queryClient = useQueryClient();

  const { data: templatesRes, refetch } = useQuery({
    queryKey: ['correspondence-templates-active'],
    queryFn: () => correspondenceApi.getTemplates(),
    staleTime: 60_000,
  });

  const { data: sekolahRes } = useQuery({
    queryKey: ['sekolah-profile-for-template'],
    queryFn: () => sekolahApi.getProfile().catch(() => null),
    staleTime: 5 * 60_000,
  });

  const seedMutation = useMutation({
    mutationFn: () => correspondenceApi.seedDefaultTemplates(),
    onSuccess: async (res) => {
      toast.success(res.message || 'Bank template siap pakai berhasil dimuat');
      await queryClient.invalidateQueries({ queryKey: ['correspondence-templates-active'] });
      await queryClient.invalidateQueries({ queryKey: ['correspondence-templates'] });
      await refetch();
    },
    onError: () => toast.error('Gagal memuat bank template'),
  });

  const rawTop = templatesRes as unknown;
  const innerData = rawTop && typeof rawTop === 'object' && 'data' in rawTop
    ? (rawTop as { data: unknown }).data
    : rawTop;
  const rawList: TemplateSurat[] = Array.isArray(innerData)
    ? (innerData as TemplateSurat[])
    : Array.isArray((innerData as { list?: TemplateSurat[] } | null)?.list)
    ? ((innerData as { list: TemplateSurat[] }).list || [])
    : [];
  const list = rawList.filter((t) => t.is_active !== false);

  const sekolah = ((sekolahRes as { data?: Record<string, unknown> } | null)?.data || sekolahRes || {}) as Record<string, unknown>;
  const schoolName = typeof sekolah.nama === 'string' ? sekolah.nama : 'Sekolah';
  const kepsekName = typeof sekolah.kepala_sekolah === 'string' ? sekolah.kepala_sekolah : 'Kepala Sekolah';
  const schoolNpsn = typeof sekolah.npsn === 'string' && sekolah.npsn ? sekolah.npsn : '-';
  const schoolAlamat = typeof sekolah.alamat === 'string' && sekolah.alamat ? sekolah.alamat : '-';
  const kepsekNip = typeof sekolah.nip_kepala === 'string' && sekolah.nip_kepala ? sekolah.nip_kepala : '-';
  const schoolDomain =
    typeof sekolah.website === 'string' && sekolah.website
      ? sekolah.website.replace(/^https?:\/\//i, '').replace(/\/+$/, '')
      : '[namasekolah.sch.id]';

  const handlePick = (templateId: string) => {
    const found = list.find((t) => t.id === templateId);
    if (!found) return;

    const todayText = new Date().toLocaleDateString('id-ID', { dateStyle: 'long' });
    let content = found.isi_template || '';
    const replacements: Record<string, string> = {
      nama_sekolah: schoolName,
      kepala_sekolah: kepsekName,
      nip_kepala: kepsekNip,
      npsn: schoolNpsn,
      alamat_sekolah: schoolAlamat,
      nama_domain: schoolDomain,
      tanggal: todayText,
      nomor_surat: nomorSurat || '[Nomor Surat]',
      tahun_ajaran: `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`,
    };
    for (const [k, v] of Object.entries(replacements)) {
      content = content.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
    }

    // Konversi plain-text ke paragraf HTML rapi bila belum berformat HTML agar tampil seperti Word
    if (!/<[a-z][\s\S]*>/i.test(content)) {
      content = content
        .split(/\r?\n\r?\n/)
        ?.map((para) => `<p>${para.replace(/\r?\n/g, '<br/>')}</p>`)
        .join('');
    }

    onApplyTemplate(found, content);
    toast.success(`Template "${found.nama_template}" diterapkan.`);
  };

  return (
    <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/50 space-y-2">
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5" />
          <span>Bank Template Surat</span>
        </span>
        <div className="flex items-center gap-1.5">
          {onManageTemplates && (
            <button
              type="button"
              onClick={onManageTemplates}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-emerald-50 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
            >
              <Edit3 className="w-3 h-3" />
              <span>Edit Template</span>
            </button>
          )}
          <button
            type="button"
            disabled={seedMutation.isPending}
            onClick={() => seedMutation.mutate()}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>
              {seedMutation.isPending
                ? 'Memuat...'
                : list.length === 0
                ? 'Muat Bawaan'
                : 'Sinkron'}
            </span>
          </button>
        </div>
      </div>

      {list.length > 0 && (
        <SearchableSelect
          id="pick_template_surat"
          aria-label="Pilih Bank Template Surat"
          value=""
          onValueChange={handlePick}
          options={list?.map((t) => ({
            value: t.id,
            label: `[${t.kategori || 'Umum'}] ${t.nama_template}`,
          }))}
          placeholder="Pilih template untuk mengisi isi surat otomatis..."
        />
      )}
    </div>
  );
};
