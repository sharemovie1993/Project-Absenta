import React, { useState, useEffect } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Badge } from '@/components/ui/Badge';
import toast from 'react-hot-toast';
import { Plus, Trash2, Layers, ListChecks, Save, ChevronUp, ChevronDown } from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  type BkInstrumen,
  type BkInstrumenDimensi,
  type BkInstrumenQuestion,
  type BkQuestionType,
} from '@/api/bkAsesmenDigital.api';

interface BkInstrumentBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editingInstrumen?: BkInstrumen | null;
  readOnlyPreview?: boolean;
}

export const BkInstrumentBuilderModal: React.FC<BkInstrumentBuilderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  editingInstrumen = null,
  readOnlyPreview = false,
}) => {
  const [nama, setNama] = useState('');
  const [singkatan, setSingkatan] = useState('');
  const [kode, setKode] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [tipeScoring, setTipeScoring] = useState<'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM'>('DOMINANT_CATEGORY');
  const [dimensions, setDimensions] = useState<BkInstrumenDimensi[]>([
    { kode: 'ASPEK_1', label: 'Aspek 1', deskripsi: '', rekomendasi: '' },
    { kode: 'ASPEK_2', label: 'Aspek 2', deskripsi: '', rekomendasi: '' },
  ]);
  const [questions, setQuestions] = useState<BkInstrumenQuestion[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingInstrumen) {
      setNama(editingInstrumen.nama || '');
      setSingkatan(editingInstrumen.singkatan || '');
      setKode(editingInstrumen.kode || '');
      setDeskripsi(editingInstrumen.deskripsi || '');
      setTipeScoring(editingInstrumen.tipe_scoring || 'DOMINANT_CATEGORY');
      setDimensions(
        Array.isArray(editingInstrumen.kategori_config) && editingInstrumen.kategori_config.length > 0
          ? editingInstrumen.kategori_config
          : [{ kode: 'UMUM', label: 'Umum' }]
      );
      setQuestions(
        Array.isArray(editingInstrumen.questions_json)
          ? editingInstrumen.questions_json
          : []
      );
    } else {
      setNama('');
      setSingkatan('');
      setKode('');
      setDeskripsi('');
      setTipeScoring('DOMINANT_CATEGORY');
      setDimensions([
        { kode: 'ASPEK_1', label: 'Aspek 1', deskripsi: '', rekomendasi: '' },
        { kode: 'ASPEK_2', label: 'Aspek 2', deskripsi: '', rekomendasi: '' },
      ]);
      setQuestions([
        {
          id: `q_${Date.now()}_1`,
          nomor: 1,
          teks: '',
          tipe: 'LIKERT_4',
          dimensi: 'ASPEK_1',
        },
      ]);
    }
  }, [isOpen, editingInstrumen]);

  const handleAddDimension = () => {
    const idx = dimensions.length + 1;
    setDimensions((prev) => [
      ...prev,
      { kode: `ASPEK_${idx}`, label: `Aspek ${idx}`, deskripsi: '', rekomendasi: '' },
    ]);
  };

  const handleRemoveDimension = (index: number) => {
    if (dimensions.length <= 1) {
      toast.error('Minimal harus memiliki 1 kategori/dimensi');
      return;
    }
    setDimensions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateDimension = (index: number, patch: Partial<BkInstrumenDimensi>) => {
    setDimensions((prev) =>
      prev.map((d, i) => (i === index ? { ...d, ...patch } : d))
    );
  };

  const handleAddQuestion = (defaultType: BkQuestionType = 'LIKERT_4') => {
    const defaultDim = dimensions[0]?.kode || 'UMUM';
    const nextNum = questions.length + 1;
    const baseOpts =
      defaultType === 'SINGLE_CHOICE'
        ? [
            { value: 'A', label: 'Pilihan A', dimensi: dimensions[0]?.kode || defaultDim, skor: 1 },
            { value: 'B', label: 'Pilihan B', dimensi: dimensions[1]?.kode || defaultDim, skor: 1 },
          ]
        : undefined;

    setQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}_${nextNum}`,
        nomor: nextNum,
        teks: '',
        tipe: defaultType,
        dimensi: defaultDim,
        options: baseOpts,
      },
    ]);
  };

  const handleUpdateQuestion = (index: number, patch: Partial<BkInstrumenQuestion>) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== index) return q;
        const next = { ...q, ...patch };
        if (patch.tipe === 'SINGLE_CHOICE' && (!next.options || next.options.length === 0)) {
          const fallbackDim = dimensions[0]?.kode || 'UMUM';
          next.options = [
            { value: 'A', label: 'Pilihan A', dimensi: dimensions[0]?.kode || fallbackDim, skor: 1 },
            { value: 'B', label: 'Pilihan B', dimensi: dimensions[1]?.kode || fallbackDim, skor: 1 },
          ];
        }
        return next;
      })
    );
  };

  const handleRemoveQuestion = (index: number) => {
    if (questions.length <= 1) {
      toast.error('Minimal harus ada 1 butir pertanyaan');
      return;
    }
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveQuestion = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleAddOption = (qIndex: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const opts = q.options || [];
        const letter = String.fromCharCode(65 + opts.length);
        return {
          ...q,
          options: [
            ...opts,
            {
              value: letter,
              label: `Pilihan ${letter}`,
              dimensi: dimensions[0]?.kode || 'UMUM',
              skor: 1,
            },
          ],
        };
      })
    );
  };

  const handleUpdateOption = (
    qIndex: number,
    optIndex: number,
    patch: Partial<{ value: string; label: string; dimensi: string; skor: number }>
  ) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const opts = (q.options || []).map((o, oi) => (oi === optIndex ? { ...o, ...patch } : o));
        return { ...q, options: opts };
      })
    );
  };

  const handleRemoveOption = (qIndex: number, optIndex: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const opts = q.options || [];
        if (opts.length <= 2) {
          toast.error('Pilihan ganda minimal memiliki 2 opsi');
          return q;
        }
        return { ...q, options: opts.filter((_, oi) => oi !== optIndex) };
      })
    );
  };

  const handleSave = async () => {
    if (!nama.trim()) {
      toast.error('Nama instrumen wajib diisi');
      return;
    }
    const cleanDims = dimensions
      .map((d) => ({
        ...d,
        kode: d.kode.trim().toUpperCase().replace(/\s+/g, '_'),
        label: d.label.trim(),
      }))
      .filter((d) => d.kode && d.label);

    if (cleanDims.length === 0) {
      toast.error('Lengkapi minimal 1 kategori/dimensi penilaian');
      return;
    }

    const cleanQuestions = questions
      .map((q, idx) => ({
        ...q,
        nomor: idx + 1,
        teks: q.teks.trim(),
      }))
      .filter((q) => q.teks.length > 0);

    if (cleanQuestions.length === 0) {
      toast.error('Minimal harus ada 1 pertanyaan yang terisi teksnya');
      return;
    }

    for (const q of cleanQuestions) {
      if (q.tipe === 'SINGLE_CHOICE') {
        if (!q.options || q.options.length < 2 || q.options.some((o) => !o.label.trim())) {
          toast.error(`Pertanyaan #${q.nomor} bertipe pilihan ganda wajib memiliki minimal 2 opsi terisi`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const payload = {
        kode: kode.trim() || null,
        nama: nama.trim(),
        singkatan: singkatan.trim() || null,
        deskripsi: deskripsi.trim() || null,
        tipe_scoring: tipeScoring,
        kategori_config: cleanDims,
        questions_json: cleanQuestions,
      };

      if (editingInstrumen) {
        await bkAsesmenDigitalApi.updateInstrumen(editingInstrumen.id, payload);
        toast.success('Instrumen asesmen berhasil diperbarui!');
      } else {
        await bkAsesmenDigitalApi.createInstrumen(payload);
        toast.success('Instrumen asesmen custom berhasil dibuat!');
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan instrumen');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={
        readOnlyPreview
          ? `Pratinjau Instrumen: ${editingInstrumen?.nama || ''}`
          : editingInstrumen
          ? `Edit Instrumen: ${editingInstrumen.nama}`
          : 'Buat Instrumen Asesmen BK Custom'
      }
    >
      <div className="p-4 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
        {/* Identitas Instrumen */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
          <div className="sm:col-span-6 space-y-1">
            <Label className="text-xs font-bold">Nama Instrumen *</Label>
            <Input
              value={nama}
              disabled={readOnlyPreview}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Angket Kesiapan Kerja / Stres Belajar"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-xs font-bold">Singkatan</Label>
            <Input
              value={singkatan}
              disabled={readOnlyPreview}
              onChange={(e) => setSingkatan(e.target.value)}
              placeholder="Contoh: AKK"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-xs font-bold">Metode Skor</Label>
            <select
              value={tipeScoring}
              disabled={readOnlyPreview}
              onChange={(e) => setTipeScoring(e.target.value as any)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
            >
              <option value="DOMINANT_CATEGORY">Kategori Dominan (VAK/AKPD/RIASEC)</option>
              <option value="CHECKLIST_BURDEN">Beban Ceklis Masalah (DCM)</option>
              <option value="LIKERT_SUM">Total Skor Skala Likert</option>
            </select>
          </div>
          <div className="sm:col-span-12 space-y-1">
            <Label className="text-xs font-bold">Deskripsi Singkat</Label>
            <Input
              value={deskripsi}
              disabled={readOnlyPreview}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Tujuan instrumen & gambaran interpretasi"
            />
          </div>
        </div>

        {/* Bagian 1: Kategori / Dimensi */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                Kategori / Dimensi Penilaian ({dimensions.length})
              </h4>
            </div>
            {!readOnlyPreview && (
              <Button type="button" size="sm" variant="outline" onClick={handleAddDimension} className="h-7 text-xs">
                <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Dimensi
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {dimensions.map((dim, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={dim.kode}
                    disabled={readOnlyPreview}
                    onChange={(e) => handleUpdateDimension(idx, { kode: e.target.value.toUpperCase() })}
                    placeholder="KODE"
                    className="w-28 h-8 text-xs font-mono font-bold uppercase"
                  />
                  <Input
                    value={dim.label}
                    disabled={readOnlyPreview}
                    onChange={(e) => handleUpdateDimension(idx, { label: e.target.value })}
                    placeholder="Nama Kategori / Dimensi"
                    className="flex-1 h-8 text-xs font-semibold"
                  />
                  {!readOnlyPreview && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDimension(idx)}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                      title="Hapus dimensi"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <Input
                  value={dim.rekomendasi || ''}
                  disabled={readOnlyPreview}
                  onChange={(e) => handleUpdateDimension(idx, { rekomendasi: e.target.value })}
                  placeholder="Rekomendasi layanan BK jika dimensi ini dominan (opsional)"
                  className="h-8 text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Bagian 2: Daftar Butir Pertanyaan */}
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                Butir Pertanyaan / Pernyataan ({questions.length} Soal)
              </h4>
            </div>
            {!readOnlyPreview && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button type="button" size="sm" variant="outline" onClick={() => handleAddQuestion('LIKERT_4')} className="h-7 text-xs">
                  <Plus className="w-3.5 h-3.5 mr-1" /> Skala 1–4
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => handleAddQuestion('YES_NO')} className="h-7 text-xs">
                  <Plus className="w-3.5 h-3.5 mr-1" /> Ya / Tidak
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => handleAddQuestion('SINGLE_CHOICE')} className="h-7 text-xs">
                  <Plus className="w-3.5 h-3.5 mr-1" /> Pilihan Ganda
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {questions.map((q, qIdx) => (
              <div
                key={q.id || qIdx}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2.5"
              >
                <div className="flex items-start gap-2.5">
                  <Badge variant="outline" className="mt-1 shrink-0 font-mono font-bold text-[11px]">
                    #{qIdx + 1}
                  </Badge>
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        value={q.teks}
                        disabled={readOnlyPreview}
                        onChange={(e) => handleUpdateQuestion(qIdx, { teks: e.target.value })}
                        placeholder="Tuliskan pernyataan atau pertanyaan untuk siswa..."
                        className="flex-1 text-xs"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={q.tipe}
                          disabled={readOnlyPreview}
                          onChange={(e) => handleUpdateQuestion(qIdx, { tipe: e.target.value as BkQuestionType })}
                          className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
                        >
                          <option value="LIKERT_4">Skala Likert 1–4</option>
                          <option value="LIKERT_5">Skala Likert 1–5</option>
                          <option value="YES_NO">Ya / Tidak</option>
                          <option value="SINGLE_CHOICE">Pilihan Ganda (A/B/C)</option>
                        </select>
                        {q.tipe !== 'SINGLE_CHOICE' && (
                          <select
                            value={q.dimensi || dimensions[0]?.kode || ''}
                            disabled={readOnlyPreview}
                            onChange={(e) => handleUpdateQuestion(qIdx, { dimensi: e.target.value })}
                            className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold max-w-[140px]"
                          >
                            {dimensions.map((d) => (
                              <option key={d.kode} value={d.kode}>
                                {d.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>

                    {/* Opsi khusus Pilihan Ganda */}
                    {q.tipe === 'SINGLE_CHOICE' && (
                      <div className="pl-2 border-l-2 border-indigo-200 dark:border-indigo-900 space-y-1.5">
                        {(q.options || []).map((opt, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                            <Input
                              value={opt.value}
                              disabled={readOnlyPreview}
                              onChange={(e) => handleUpdateOption(qIdx, optIdx, { value: e.target.value })}
                              className="w-12 h-8 text-xs font-bold text-center"
                            />
                            <Input
                              value={opt.label}
                              disabled={readOnlyPreview}
                              onChange={(e) => handleUpdateOption(qIdx, optIdx, { label: e.target.value })}
                              placeholder="Teks pilihan jawaban"
                              className="flex-1 h-8 text-xs"
                            />
                            <select
                              value={opt.dimensi || dimensions[0]?.kode || ''}
                              disabled={readOnlyPreview}
                              onChange={(e) => handleUpdateOption(qIdx, optIdx, { dimensi: e.target.value })}
                              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold"
                            >
                              {dimensions.map((d) => (
                                <option key={d.kode} value={d.kode}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                            {!readOnlyPreview && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOption(qIdx, optIdx)}
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                        {!readOnlyPreview && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => handleAddOption(qIdx)} className="h-6 text-[11px] text-indigo-600 px-2">
                            <Plus className="w-3 h-3 mr-1" /> Tambah Opsi
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {!readOnlyPreview && (
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveQuestion(qIdx, -1)}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                        title="Naikkan"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveQuestion(qIdx, 1)}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                        title="Turunkan"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(qIdx)}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                        title="Hapus soal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            {readOnlyPreview ? 'Tutup' : 'Batal'}
          </Button>
          {!readOnlyPreview && (
            <Button type="button" onClick={handleSave} disabled={saving}>
              <Save className="w-4 h-4 mr-1.5" />
              {saving ? 'Menyimpan...' : 'Simpan Instrumen'}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};
