import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import toast from 'react-hot-toast';
import useConfirm from '@/hooks/useConfirm';
import { Plus, Eye, Copy, Edit2, Trash2, Play, Sparkles, BookOpen } from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  bkAsesmenDigitalQueryKeys,
  type BkInstrumen,
} from '@/api/bkAsesmenDigital.api';
import { BkInstrumentBuilderModal } from './BkInstrumentBuilderModal';

interface BkInstrumentBankTabProps {
  onCreateSessionWithInstrumen: (instrumenId: string) => void;
}

const SCORING_LABEL: Record<string, string> = {
  DOMINANT_CATEGORY: 'Kategori Dominan',
  CHECKLIST_BURDEN: 'Beban Ceklis Masalah',
  LIKERT_SUM: 'Skor Total Likert',
};

export const BkInstrumentBankTab: React.FC<BkInstrumentBankTabProps> = ({
  onCreateSessionWithInstrumen,
}) => {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingInstrumen, setEditingInstrumen] = useState<BkInstrumen | null>(null);
  const [readOnlyPreview, setReadOnlyPreview] = useState(false);
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const { data: res, isLoading, refetch } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.instrumen(),
    queryFn: () => bkAsesmenDigitalApi.listInstrumen(false),
    staleTime: 2 * 60 * 1000,
  });

  const instruments = res?.data || [];

  const handleDuplicate = async (item: BkInstrumen) => {
    try {
      await bkAsesmenDigitalApi.duplicateInstrumen(item.id);
      toast.success(`"${item.nama}" berhasil disalin menjadi versi custom!`);
      queryClient.invalidateQueries({ queryKey: bkAsesmenDigitalQueryKeys.instrumen() });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyalin instrumen');
    }
  };

  const handleDelete = async (item: BkInstrumen) => {
    const ok = await confirm({
      title: 'Hapus Instrumen Custom?',
      message: `Instrumen "${item.nama}" akan dihapus atau dinonaktifkan jika sudah memiliki riwayat sesi.`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (!ok) return;

    try {
      await bkAsesmenDigitalApi.deleteInstrumen(item.id);
      toast.success('Instrumen berhasil dihapus');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menghapus instrumen');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-indigo-600" />
            Bank Instrumen Digital BK &amp; Custom Builder
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            4 instrumen standar BK siap pakai tersedia otomatis. Duplikasi atau buat instrumen baru sesuai kebutuhan sekolah.
          </p>
        </div>
        <Button
          variant="toolbarPrimary"
          size="toolbar"
          onClick={() => {
            setEditingInstrumen(null);
            setReadOnlyPreview(false);
            setBuilderOpen(true);
          }}
        >
          <Plus className="w-3.5 h-3.5 mr-1" /> Buat Instrumen Custom
        </Button>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Memuat bank instrumen digital BK...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {instruments.map((inst) => (
            <Card
              key={inst.id}
              className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {inst.is_preset ? (
                      <Badge variant="success" className="text-[10px] font-black uppercase flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Preset Standar
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] font-black uppercase text-indigo-600 border-indigo-200">
                        Custom
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] font-semibold">
                      {SCORING_LABEL[inst.tipe_scoring] || inst.tipe_scoring}
                    </Badge>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-slate-500 shrink-0">
                    {inst.question_count ?? inst.questions_json?.length ?? 0} Soal • {inst.dimension_count ?? inst.kategori_config?.length ?? 0} Dimensi
                  </span>
                </div>

                <div>
                  <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">{inst.nama}</h5>
                  {inst.deskripsi && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {inst.deskripsi}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1 pt-0.5">
                  {(inst.kategori_config || []).slice(0, 6).map((dim) => (
                    <span
                      key={dim.kode}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      {dim.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingInstrumen(inst);
                      setReadOnlyPreview(inst.is_preset);
                      setBuilderOpen(true);
                    }}
                    className="h-7 px-2 text-xs text-slate-600"
                    title={inst.is_preset ? 'Pratinjau butir soal' : 'Edit instrumen'}
                  >
                    {inst.is_preset ? <Eye className="w-3.5 h-3.5 mr-1" /> : <Edit2 className="w-3.5 h-3.5 mr-1" />}
                    {inst.is_preset ? 'Pratinjau' : 'Edit'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDuplicate(inst)}
                    className="h-7 px-2 text-xs text-indigo-600"
                    title="Salin menjadi versi custom yang dapat dimodifikasi"
                  >
                    <Copy className="w-3.5 h-3.5 mr-1" /> Duplikasi
                  </Button>
                  {!inst.is_preset && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDelete(inst)}
                      className="h-7 px-2 text-xs text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>

                <Button
                  size="sm"
                  onClick={() => onCreateSessionWithInstrumen(inst.id)}
                  className="h-8 px-3 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl"
                >
                  <Play className="w-3.5 h-3.5 mr-1" /> Buat Sesi
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <BkInstrumentBuilderModal
        isOpen={builderOpen}
        onClose={() => setBuilderOpen(false)}
        onSuccess={() => refetch()}
        editingInstrumen={editingInstrumen}
        readOnlyPreview={readOnlyPreview}
        onDuplicate={(inst) => handleDuplicate(inst)}
        onCreateSession={(instId) => onCreateSessionWithInstrumen(instId)}
      />
    </div>
  );
};
