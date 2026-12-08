import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import toast from 'react-hot-toast';
import {
  Plus,
  Trash2,
  Layers,
  Save,
  ChevronUp,
  ChevronDown,
  X,
  Edit2,
  Check,
  Copy,
  Rocket,
  Sparkles,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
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
  onDuplicate?: (instrumen: BkInstrumen) => void;
  onCreateSession?: (instrumenId: string) => void;
}

const SCORING_LABEL: Record<string, string> = {
  DOMINANT_CATEGORY: 'Kategori Dominan (VAK / AKPD / RIASEC)',
  CHECKLIST_BURDEN: 'Beban Ceklis Masalah (DCM)',
  LIKERT_SUM: 'Skor Total Skala Likert',
};

const TIPE_SOAL_LABEL: Record<BkQuestionType, string> = {
  SINGLE_CHOICE: 'Pilihan Ganda',
  YES_NO: 'Ya / Tidak',
  LIKERT_4: 'Skala Likert 1–4',
  LIKERT_5: 'Skala Likert 1–5',
};

const LIKERT_4_PILLS = ['1 · Sangat Tidak Sesuai', '2 · Kurang Sesuai', '3 · Sesuai', '4 · Sangat Sesuai'];
const LIKERT_5_PILLS = ['1 · STS', '2 · TS', '3 · Netral', '4 · Setuju', '5 · SS'];

export const BkInstrumentBuilderModal: React.FC<BkInstrumentBuilderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  editingInstrumen = null,
  readOnlyPreview = false,
  onDuplicate,
  onCreateSession,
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
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [filterDimensi, setFilterDimensi] = useState<string>('ALL');
  const [showMetaEditor, setShowMetaEditor] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFilterDimensi('ALL');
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
      setActiveCardId(null);
      setShowMetaEditor(!readOnlyPreview);
    } else {
      const firstId = `q_${Date.now()}_1`;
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
          id: firstId,
          nomor: 1,
          teks: '',
          tipe: 'LIKERT_4',
          dimensi: 'ASPEK_1',
        },
      ]);
      setActiveCardId(firstId);
      setShowMetaEditor(true);
    }
  }, [isOpen, editingInstrumen, readOnlyPreview]);

  const dimLabelMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of dimensions) {
      if (d.kode) m.set(d.kode.toUpperCase(), d.label || d.kode);
    }
    return m;
  }, [dimensions]);

  const filteredQuestions = useMemo(() => {
    if (filterDimensi === 'ALL') return questions;
    return questions.filter((q) => {
      if (q.tipe === 'SINGLE_CHOICE' && Array.isArray(q.options)) {
        return q.options.some((o) => String(o.dimensi || '').toUpperCase() === filterDimensi.toUpperCase());
      }
      return String(q.dimensi || '').toUpperCase() === filterDimensi.toUpperCase();
    });
  }, [questions, filterDimensi]);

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
    const defaultDim = filterDimensi !== 'ALL' ? filterDimensi : (dimensions[0]?.kode || 'UMUM');
    const nextNum = questions.length + 1;
    const newId = `q_${Date.now()}_${nextNum}`;
    const baseOpts =
      defaultType === 'SINGLE_CHOICE'
        ? [
            { value: 'A', label: '', dimensi: dimensions[0]?.kode || defaultDim, skor: 1 },
            { value: 'B', label: '', dimensi: dimensions[1]?.kode || defaultDim, skor: 1 },
          ]
        : undefined;

    setQuestions((prev) => [
      ...prev,
      {
        id: newId,
        nomor: nextNum,
        teks: '',
        tipe: defaultType,
        dimensi: defaultDim,
        options: baseOpts,
      },
    ]);
    setActiveCardId(newId);
  };

  const handleUpdateQuestion = (id: string, patch: Partial<BkInstrumenQuestion>) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const next = { ...q, ...patch };
        if (patch.tipe === 'SINGLE_CHOICE' && (!next.options || next.options.length === 0)) {
          const fallbackDim = dimensions[0]?.kode || 'UMUM';
          next.options = [
            { value: 'A', label: '', dimensi: dimensions[0]?.kode || fallbackDim, skor: 1 },
            { value: 'B', label: '', dimensi: dimensions[1]?.kode || fallbackDim, skor: 1 },
          ];
        }
        return next;
      })
    );
  };

  const handleRemoveQuestion = (id: string) => {
    if (questions.length <= 1) {
      toast.error('Minimal harus ada 1 butir pertanyaan');
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    if (activeCardId === id) setActiveCardId(null);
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

  const handleAddOption = (qId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const opts = q.options || [];
        const letter = String.fromCharCode(65 + opts.length);
        return {
          ...q,
          options: [
            ...opts,
            {
              value: letter,
              label: '',
              dimensi: dimensions[0]?.kode || 'UMUM',
              skor: 1,
            },
          ],
        };
      })
    );
  };

  const handleUpdateOption = (
    qId: string,
    optIndex: number,
    patch: Partial<{ value: string; label: string; dimensi: string; skor: number }>
  ) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const opts = (q.options || []).map((o, oi) => (oi === optIndex ? { ...o, ...patch } : o));
        return { ...q, options: opts };
      })
    );
  };

  const handleRemoveOption = (qId: string, optIndex: number) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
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
      setShowMetaEditor(true);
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
      setShowMetaEditor(true);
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
          toast.error(`Soal #${q.nomor} bertipe pilihan ganda wajib memiliki minimal 2 opsi terisi`);
          setActiveCardId(q.id);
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
      title=""
      size="full"
      disableClose={true}
      className="p-0 border-0 bg-transparent shadow-2xl"
      contentClassName="p-0 overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 max-h-[96vh] sm:max-h-[92vh]"
    >
      <div className="flex flex-col h-full max-h-[96vh] sm:max-h-[92vh] overflow-hidden text-slate-800 dark:text-slate-100">
        {/* ── 1. STICKY TOP HEADER CARD (GAYA CBT BANK SOAL STUDIO) ── */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200/90 dark:border-slate-800 shrink-0 z-20 shadow-xs">
          <div className="h-1.5 bg-indigo-600 w-full" />

          <div className="px-3.5 py-3 sm:px-6 sm:py-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {editingInstrumen?.is_preset ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      <Sparkles size={11} /> Preset Standar BK
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900/50">
                      {editingInstrumen ? 'Custom Instrumen' : 'Builder Baru'}
                    </span>
                  )}
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {SCORING_LABEL[tipeScoring] || tipeScoring}
                  </span>
                </div>

                <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                  {readOnlyPreview
                    ? `Pratinjau Instrumen: ${nama || '-'}`
                    : nama.trim() || 'Instrumen Asesmen BK Custom'}
                </h1>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold border border-indigo-200/80 dark:border-indigo-800/80 text-[11px]">
                    {dimensions.length} Dimensi
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px]">
                    {questions.length} Soal
                  </span>
                </div>

                {readOnlyPreview ? (
                  <>
                    {editingInstrumen && onDuplicate && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          onClose();
                          onDuplicate(editingInstrumen);
                        }}
                        className="border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 font-bold text-xs h-8 sm:h-9 px-3 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy size={14} />
                        <span>Duplikasi &amp; Edit</span>
                      </Button>
                    )}
                    {editingInstrumen && onCreateSession && (
                      <Button
                        type="button"
                        onClick={() => {
                          onClose();
                          onCreateSession(editingInstrumen.id);
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-8 sm:h-9 px-3 sm:px-4 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Rocket size={14} />
                        <span>Buat Sesi</span>
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleAddQuestion('LIKERT_4')}
                      className="border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 font-bold text-xs h-8 sm:h-9 px-3 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Tambah Soal</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={saving}
                      onClick={handleSave}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-8 sm:h-9 px-3.5 sm:px-4 rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save size={14} />
                      <span>{saving ? 'Menyimpan...' : 'Simpan Instrumen'}</span>
                    </Button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  aria-label="Tutup modal"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Filter Dimensi Bar */}
            {dimensions.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                <button
                  type="button"
                  onClick={() => setFilterDimensi('ALL')}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border',
                    filterDimensi === 'ALL'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  )}
                >
                  Semua ({questions.length})
                </button>
                {dimensions.map((d) => {
                  const count = questions.filter((q) =>
                    q.tipe === 'SINGLE_CHOICE' && Array.isArray(q.options)
                      ? q.options.some((o) => String(o.dimensi || '').toUpperCase() === d.kode.toUpperCase())
                      : String(q.dimensi || '').toUpperCase() === d.kode.toUpperCase()
                  ).length;
                  return (
                    <button
                      key={d.kode}
                      type="button"
                      onClick={() => setFilterDimensi(d.kode)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border',
                        filterDimensi === d.kode
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                      )}
                    >
                      {d.label} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── 2. SCROLLABLE LIVE FORM STREAM (LEGA SEPERTI CBT BANK SOAL) ── */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 custom-scrollbar">
          <div className="max-w-3xl mx-auto space-y-3.5 pb-24">
            {/* Kartu Identitas & Dimensi Penilaian */}
            {readOnlyPreview ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-3.5">
                {deskripsi && (
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {deskripsi}
                  </p>
                )}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Dimensi / Kategori Penilaian ({dimensions.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {dimensions.map((d) => (
                      <div
                        key={d.kode}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {d.label}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[10px] font-mono font-bold">
                            {d.kode}
                          </span>
                        </div>
                        {d.deskripsi && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {d.deskripsi}
                          </p>
                        )}
                        {d.rekomendasi && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 leading-relaxed pt-0.5">
                            <strong>Saran BK:</strong> {d.rekomendasi}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowMetaEditor((v) => !v)}
                  className="w-full px-4 sm:px-5 py-3 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <BookOpen className="w-4 h-4 text-indigo-600" />
                    <span>Identitas Instrumen &amp; Dimensi Penilaian ({dimensions.length})</span>
                  </div>
                  <span className="text-[11px] font-bold text-indigo-600">
                    {showMetaEditor ? 'Ciutkan' : 'Ubah Pengaturan'}
                  </span>
                </button>

                {showMetaEditor && (
                  <div className="p-4 sm:p-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6 space-y-1">
                        <Label className="text-xs font-bold">Nama Instrumen *</Label>
                        <Input
                          value={nama}
                          onChange={(e) => setNama(e.target.value)}
                          placeholder="Contoh: Angket Kesiapan Kerja / Stres Belajar"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-xs font-bold">Singkatan</Label>
                        <Input
                          value={singkatan}
                          onChange={(e) => setSingkatan(e.target.value)}
                          placeholder="AKK"
                        />
                      </div>
                      <div className="sm:col-span-4 space-y-1">
                        <Label className="text-xs font-bold">Metode Skoring</Label>
                        <select
                          value={tipeScoring}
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
                          onChange={(e) => setDeskripsi(e.target.value)}
                          placeholder="Tujuan instrumen & gambaran interpretasi hasil..."
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-indigo-600" /> Kategori / Dimensi Penilaian
                        </span>
                        <Button type="button" size="sm" variant="outline" onClick={handleAddDimension} className="h-7 text-xs">
                          <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Dimensi
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {dimensions.map((dim, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <Input
                                value={dim.kode}
                                onChange={(e) => handleUpdateDimension(idx, { kode: e.target.value.toUpperCase() })}
                                placeholder="KODE"
                                className="w-28 h-8 text-xs font-mono font-bold uppercase"
                              />
                              <Input
                                value={dim.label}
                                onChange={(e) => handleUpdateDimension(idx, { label: e.target.value })}
                                placeholder="Label Dimensi"
                                className="flex-1 h-8 text-xs font-semibold"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveDimension(idx)}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                                title="Hapus dimensi"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <Input
                              value={dim.rekomendasi || ''}
                              onChange={(e) => handleUpdateDimension(idx, { rekomendasi: e.target.value })}
                              placeholder="Rekomendasi layanan BK bila aspek ini dominan..."
                              className="h-8 text-[11px]"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Stream Kartu Soal #1..#N (Adopsi gaya CBT Bank Soal Detail Modal) */}
            {filteredQuestions.map((q) => {
              const globalIndex = questions.findIndex((item) => item.id === q.id);
              const displayNomor = (globalIndex !== -1 ? globalIndex : 0) + 1;
              const isEditingThisCard = !readOnlyPreview && activeCardId === q.id;
              const dimLabel = q.dimensi ? (dimLabelMap.get(q.dimensi.toUpperCase()) || q.dimensi) : '';

              if (isEditingThisCard) {
                return (
                  <div
                    key={q.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 shadow-md border border-slate-200 dark:border-slate-800 border-l-4 border-l-indigo-600 ring-2 ring-indigo-500/20 space-y-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-black text-xs font-mono">
                          {displayNomor}
                        </span>
                        <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">
                          Sedang Mengedit Soal #{displayNomor}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select
                          value={q.tipe}
                          onChange={(e) => handleUpdateQuestion(q.id, { tipe: e.target.value as BkQuestionType })}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                        >
                          <option value="LIKERT_4">Skala Likert 1–4</option>
                          <option value="LIKERT_5">Skala Likert 1–5</option>
                          <option value="YES_NO">Ya / Tidak</option>
                          <option value="SINGLE_CHOICE">Pilihan Ganda (A/B/C)</option>
                        </select>
                        {q.tipe !== 'SINGLE_CHOICE' && (
                          <select
                            value={q.dimensi || dimensions[0]?.kode || ''}
                            onChange={(e) => handleUpdateQuestion(q.id, { dimensi: e.target.value })}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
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

                    <div className="space-y-1">
                      <Label className="text-xs font-bold">Teks Pertanyaan / Pernyataan *</Label>
                      <textarea
                        rows={2}
                        autoFocus
                        value={q.teks}
                        onChange={(e) => handleUpdateQuestion(q.id, { teks: e.target.value })}
                        placeholder="Tuliskan pernyataan atau pertanyaan untuk siswa secara lengkap..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    {q.tipe === 'SINGLE_CHOICE' && (
                      <div className="space-y-2 pt-1">
                        <Label className="text-xs font-bold">Opsi Jawaban &amp; Pemetaan Dimensi</Label>
                        <div className="space-y-2">
                          {(q.options || []).map((opt, optIdx) => (
                            <div key={optIdx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                              <div className="flex items-center gap-2 flex-1">
                                <Input
                                  value={opt.value}
                                  onChange={(e) => handleUpdateOption(q.id, optIdx, { value: e.target.value })}
                                  className="w-12 h-9 text-xs font-black text-center shrink-0"
                                />
                                <Input
                                  value={opt.label}
                                  onChange={(e) => handleUpdateOption(q.id, optIdx, { label: e.target.value })}
                                  placeholder={`Teks pilihan ${opt.value}...`}
                                  className="flex-1 h-9 text-xs sm:text-sm"
                                />
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <select
                                  value={opt.dimensi || dimensions[0]?.kode || ''}
                                  onChange={(e) => handleUpdateOption(q.id, optIdx, { dimensi: e.target.value })}
                                  className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex-1 sm:flex-none"
                                >
                                  {dimensions.map((d) => (
                                    <option key={d.kode} value={d.kode}>
                                      {d.label}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOption(q.id, optIdx)}
                                  className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                                  title="Hapus opsi"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleAddOption(q.id)}
                          className="h-8 text-xs text-indigo-600 border-indigo-200"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Opsi Jawaban
                        </Button>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemoveQuestion(q.id)}
                        className="text-rose-600 hover:bg-rose-50 text-xs h-8"
                      >
                        <Trash2 className="w-3.5 h-3.5 mr-1" /> Hapus Soal
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setActiveCardId(null)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 px-4 rounded-xl"
                      >
                        <Check className="w-3.5 h-3.5 mr-1" /> Selesai Edit Soal
                      </Button>
                    </div>
                  </div>
                );
              }

              // Mode Tampil Rapi (Read Card — ala CbtBankSoalDetailModal)
              return (
                <div
                  key={q.id}
                  onClick={() => {
                    if (!readOnlyPreview) setActiveCardId(q.id);
                  }}
                  className={cn(
                    'bg-white dark:bg-slate-900 rounded-xl sm:rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/90 dark:border-slate-800 transition-all space-y-3 relative',
                    !readOnlyPreview && 'hover:border-indigo-400 dark:hover:border-indigo-600 cursor-pointer group'
                  )}
                >
                  {/* Header Nomor Soal & Metadata */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-xs font-mono shrink-0">
                        {displayNomor}
                      </span>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        Soal #{displayNomor}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {TIPE_SOAL_LABEL[q.tipe]}
                      </span>
                      {q.tipe !== 'SINGLE_CHOICE' && dimLabel && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                          {dimLabel}
                        </span>
                      )}
                      {!readOnlyPreview && (
                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline">
                          (Klik untuk edit langsung)
                        </span>
                      )}
                    </div>

                    {!readOnlyPreview && (
                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleMoveQuestion(globalIndex, -1)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Naikkan urutan"
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveQuestion(globalIndex, 1)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Turunkan urutan"
                        >
                          <ChevronDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveCardId(q.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer"
                          title="Edit soal"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveQuestion(q.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                          title="Hapus soal"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Teks Pertanyaan Utuh */}
                  <p className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap">
                    {q.teks || <span className="italic text-slate-400">(Teks pertanyaan belum diisi)</span>}
                  </p>

                  {/* Preview Opsi Berdasarkan Tipe */}
                  {q.tipe === 'SINGLE_CHOICE' && (
                    <div className="space-y-2 pt-0.5">
                      {(q.options || []).map((opt) => {
                        const optDimLabel = opt.dimensi ? (dimLabelMap.get(opt.dimensi.toUpperCase()) || opt.dimensi) : '';
                        return (
                          <div
                            key={opt.value}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                                {opt.value}
                              </span>
                              <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-snug pt-0.5">
                                {opt.label || <span className="italic text-slate-400">(Opsi kosong)</span>}
                              </span>
                            </div>
                            {optDimLabel && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold border border-indigo-200/70 dark:border-indigo-800 shrink-0">
                                → {optDimLabel}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.tipe === 'YES_NO' && (
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Ya, sesuai / pernah dialami</span>
                      </div>
                      <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Tidak, bukan kendala bagi saya
                      </div>
                    </div>
                  )}

                  {(q.tipe === 'LIKERT_4' || q.tipe === 'LIKERT_5') && (
                    <div className={cn('grid gap-1.5 pt-0.5', q.tipe === 'LIKERT_5' ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4')}>
                      {(q.tipe === 'LIKERT_5' ? LIKERT_5_PILLS : LIKERT_4_PILLS).map((lbl) => (
                        <div
                          key={lbl}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 text-center"
                        >
                          {lbl}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Kartu Tambah Soal Baru Inline di Bawah (ala CBT Studio) */}
            {!readOnlyPreview && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border-2 border-dashed border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Tambahkan butir soal baru ke instrumen ini:
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleAddQuestion('LIKERT_4')}
                    className="h-8 text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Skala 1–4
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleAddQuestion('YES_NO')}
                    className="h-8 text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Ya / Tidak
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAddQuestion('SINGLE_CHOICE')}
                    className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Pilihan Ganda
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
