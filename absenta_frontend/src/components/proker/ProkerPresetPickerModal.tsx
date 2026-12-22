import React, { useState, useMemo } from 'react';
import { Sparkles, X, CheckCircle2, CheckSquare, Square, Loader2 } from 'lucide-react';
import type { ProkerDivisionCode, ProkerDivisiItem } from '@/api/proker-divisi.api';
import { PROKER_PRESETS_BY_DIVISION, type ProkerPresetItem } from './prokerPresets';

const MONTH_SHORT: Record<number, string> = {
  1: 'Jan', 2: 'Feb', 3: 'Mar', 4: 'Apr', 5: 'Mei', 6: 'Jun',
  7: 'Jul', 8: 'Agt', 9: 'Sep', 10: 'Okt', 11: 'Nov', 12: 'Des',
};

const DIVISION_LABELS: Record<ProkerDivisionCode, string> = {
  KURIKULUM: 'Bidang Kurikulum',
  KESISWAAN: 'Bidang Kesiswaan',
  HUBIN: 'Bidang Hubin & Humas',
  SARPRAS: 'Bidang Sarana & Prasarana',
  BPBK: 'Bimbingan & Konseling (BP/BK)',
  KAPROG: 'Program Keahlian (Kaprog)',
  TU: 'Tata Usaha Sekolah',
  KEPSEK: 'Kepala Sekolah & Manajemen',
  BKK: 'Bursa Kerja Khusus (BKK)',
  BENDAHARA: 'Bendahara & Keuangan Sekolah',
  TOOLMAN: 'Toolman / Bengkel & Lab',
  WALIKELAS: 'Wali Kelas',
  KOPERASI: 'Koperasi Sekolah',
  KETARUNAAN: 'Ketarunaan & Kedisiplinan',
  EKOLOGI: 'Ekologi & Adiwiyata',
  DHUHA: 'Pembiasaan Dhuha & Keagamaan',
};

interface ProkerPresetPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  divisionScope: ProkerDivisionCode | 'ALL';
  existingItems: ProkerDivisiItem[];
  onApplyPresets: (presets: ProkerPresetItem[]) => Promise<void>;
}

export const ProkerPresetPickerModal: React.FC<ProkerPresetPickerModalProps> = ({
  isOpen,
  onClose,
  divisionScope,
  existingItems,
  onApplyPresets,
}) => {
  const [selectedDiv, setSelectedDiv] = useState<ProkerDivisionCode>(
    divisionScope === 'ALL' ? 'KURIKULUM' : divisionScope
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeDiv: ProkerDivisionCode = divisionScope === 'ALL' ? selectedDiv : divisionScope;
  const presets = PROKER_PRESETS_BY_DIVISION[activeDiv] || [];

  const existingNamesSet = useMemo(() => {
    const s = new Set<string>();
    for (const item of existingItems) {
      s.add(item.nama_program.trim().toLowerCase());
    }
    return s;
  }, [existingItems]);

  const availablePresets = useMemo(
    () => presets.filter((p) => !existingNamesSet.has(p.nama_program.trim().toLowerCase())),
    [presets, existingNamesSet]
  );

  if (!isOpen) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllAvailable = () => {
    if (selectedIds.size === availablePresets.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(availablePresets.map((p) => p.id)));
    }
  };

  const handleConfirm = async () => {
    const picked = availablePresets.filter((p) => selectedIds.has(p.id));
    if (picked.length === 0) return;
    setIsSubmitting(true);
    try {
      await onApplyPresets(picked);
      setSelectedIds(new Set());
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold">Bank Preset Program Kerja Rutin &amp; Unggulan</h3>
              <p className="text-[11px] text-slate-300">
                Centang program standar divisi untuk langsung dimasukkan ke Draft (bisa diedit kembali sebelum ACC Kepsek).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-toolbar */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2">
          {divisionScope === 'ALL' ? (
            <select
              value={selectedDiv}
              onChange={(e) => {
                setSelectedDiv(e.target.value as ProkerDivisionCode);
                setSelectedIds(new Set());
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
            >
              {(Object.keys(DIVISION_LABELS) as ProkerDivisionCode[]).map((k) => (
                <option key={k} value={k}>
                  {DIVISION_LABELS[k]}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Divisi: {DIVISION_LABELS[activeDiv]} ({presets.length} preset standar)
            </span>
          )}

          {availablePresets.length > 0 && (
            <button
              type="button"
              onClick={handleSelectAllAvailable}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-blue-600 hover:bg-blue-50 cursor-pointer flex items-center gap-1.5"
            >
              {selectedIds.size === availablePresets.length ? (
                <CheckSquare className="w-3.5 h-3.5" />
              ) : (
                <Square className="w-3.5 h-3.5" />
              )}
              <span>
                {selectedIds.size === availablePresets.length
                  ? 'Batal Pilih Semua'
                  : `Pilih Semua (${availablePresets.length})`}
              </span>
            </button>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {presets.map((preset) => {
            const alreadyExists = existingNamesSet.has(preset.nama_program.trim().toLowerCase());
            const isChecked = selectedIds.has(preset.id);
            const monthsLabel = preset.bulan_pelaksanaan
              .split(',')
              .map((n) => MONTH_SHORT[Number(n.trim())])
              .filter(Boolean)
              .join(', ');

            return (
              <div
                key={preset.id}
                onClick={() => {
                  if (!alreadyExists) toggleId(preset.id);
                }}
                className={`p-3.5 rounded-xl border transition flex items-start gap-3 ${
                  alreadyExists
                    ? 'bg-slate-50/70 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-65 cursor-not-allowed'
                    : isChecked
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 ring-1 ring-blue-400/30 cursor-pointer'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300 cursor-pointer'
                }`}
              >
                <div className="pt-0.5 shrink-0">
                  {alreadyExists ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : isChecked ? (
                    <CheckSquare className="w-4 h-4 text-blue-600" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {preset.nama_program}
                    </span>
                    {alreadyExists && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                        Sudah Ada
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{preset.tujuan}</p>
                  <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-500 pt-0.5">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold">
                      {preset.kategori} • {preset.semester}
                    </span>
                    <span>Jadwal: <strong>{monthsLabel}</strong></span>
                    <span>• Indikator: {preset.indikator_keberhasilan}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            Terpilih: <strong>{selectedIds.size}</strong> program kerja
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0 || isSubmitting}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Tambahkan ({selectedIds.size}) ke Draft</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
