import React, { useState, useEffect } from 'react';
import { Sliders, Info, Shield, Award, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { KetarunaanSkema } from '@/api/kesiswaan/programKetarunaan.api';

export interface KetarunaanSkemaSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  skema: KetarunaanSkema | null;
  onSave: (payload: KetarunaanSkema) => Promise<void>;
  isSaving: boolean;
  tahunPelajaranId: string;
  semesterId?: string | null;
  jurusanId?: string | null;
  jurusanNama?: string;
}

export const KetarunaanSkemaSettingsModal: React.FC<KetarunaanSkemaSettingsModalProps> = ({
  isOpen,
  onClose,
  skema,
  onSave,
  isSaving,
  tahunPelajaranId,
  semesterId,
  jurusanId,
  jurusanNama,
}) => {
  const [mode, setMode] = useState<'FULL_TARUNA' | 'SEMI_TARUNA'>('SEMI_TARUNA');
  const [bobotSamapta, setBobotSamapta] = useState(25);
  const [bobotPbb, setBobotPbb] = useState(20);
  const [bobotDisiplin, setBobotDisiplin] = useState(30);
  const [bobotMental, setBobotMental] = useState(25);

  useEffect(() => {
    if (skema) {
      setMode(skema.mode_pelatihan || 'SEMI_TARUNA');
      setBobotSamapta(skema.bobot_samapta ?? 25);
      setBobotPbb(skema.bobot_pbb ?? 20);
      setBobotDisiplin(skema.bobot_disiplin ?? 30);
      setBobotMental(skema.bobot_mental ?? 25);
    }
  }, [skema]);

  if (!isOpen) return null;

  const totalBobot = bobotSamapta + bobotPbb + bobotDisiplin + bobotMental;
  const isBobotValid = totalBobot === 100;

  const applyPreset = (presetMode: 'FULL_TARUNA' | 'SEMI_TARUNA' | 'THREE_ASPECTS') => {
    if (presetMode === 'FULL_TARUNA') {
      setMode('FULL_TARUNA');
      setBobotSamapta(40);
      setBobotPbb(30);
      setBobotDisiplin(15);
      setBobotMental(15);
    } else if (presetMode === 'THREE_ASPECTS') {
      setMode('SEMI_TARUNA');
      setBobotSamapta(0);
      setBobotPbb(30);
      setBobotDisiplin(40);
      setBobotMental(30);
    } else {
      setMode('SEMI_TARUNA');
      setBobotSamapta(25);
      setBobotPbb(20);
      setBobotDisiplin(30);
      setBobotMental(25);
    }
  };

  const handleToggleAspect = (
    key: 'samapta' | 'pbb' | 'disiplin' | 'mental',
    enabled: boolean
  ) => {
    const setters = {
      samapta: setBobotSamapta,
      pbb: setBobotPbb,
      disiplin: setBobotDisiplin,
      mental: setBobotMental,
    };
    const values = {
      samapta: bobotSamapta,
      pbb: bobotPbb,
      disiplin: bobotDisiplin,
      mental: bobotMental,
    };

    // Minimal 1 aspek harus aktif
    if (!enabled) {
      const activeCount = Object.values(values).filter((v) => v > 0).length;
      if (activeCount <= 1) return;
      setters[key](0);
    } else {
      setters[key](20);
    }
  };

  const handleAutoBalance = () => {
    const entries: Array<{ key: 'samapta' | 'pbb' | 'disiplin' | 'mental'; val: number }> = [
      { key: 'samapta', val: bobotSamapta },
      { key: 'pbb', val: bobotPbb },
      { key: 'disiplin', val: bobotDisiplin },
      { key: 'mental', val: bobotMental },
    ];
    const active = entries.filter((e) => e.val > 0);
    if (active.length === 0) return;

    const sum = active.reduce((acc, e) => acc + e.val, 0);
    const nextMap: Record<string, number> = { samapta: 0, pbb: 0, disiplin: 0, mental: 0 };
    let assigned = 0;
    active.forEach((e, idx) => {
      if (idx === active.length - 1) {
        nextMap[e.key] = Math.max(0, 100 - assigned);
      } else {
        const scaled = Math.round(((e.val / sum) * 100) / 5) * 5;
        nextMap[e.key] = scaled;
        assigned += scaled;
      }
    });
    setBobotSamapta(nextMap.samapta);
    setBobotPbb(nextMap.pbb);
    setBobotDisiplin(nextMap.disiplin);
    setBobotMental(nextMap.mental);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBobotValid) return;

    await onSave({
      tahun_pelajaran_id: tahunPelajaranId,
      semester_id: semesterId || null,
      jurusan_id: jurusanId || null,
      mode_pelatihan: mode,
      bobot_samapta: bobotSamapta,
      bobot_pbb: bobotPbb,
      bobot_disiplin: bobotDisiplin,
      bobot_mental: bobotMental,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[92vh] sm:max-h-[85vh] flex flex-col shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
        
        {/* Sticky Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                Skema &amp; Bobot Penilaian Ketarunaan
              </h3>
              <p className="text-[11px] text-slate-400">
                {jurusanNama ? `Khusus Jurusan: ${jurusanNama}` : 'Berlaku Global Sekolah'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-sm font-bold shrink-0 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-5 flex-1">
          
          {/* 1. Pemilihan Mode Pelatihan */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              Pilih Karakteristik Mode &amp; Preset Aspek Penilaian
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div
                onClick={() => applyPreset('SEMI_TARUNA')}
                className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                  mode === 'SEMI_TARUNA' && bobotSamapta > 0
                    ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-200 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <Shield className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span className="font-bold text-xs">Semi (4 Aspek)</span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Samapta 25%, PBB 20%, Disiplin 30%, Mental 25%.
                </p>
              </div>

              <div
                onClick={() => applyPreset('THREE_ASPECTS')}
                className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                  bobotSamapta === 0 && bobotPbb > 0 && bobotDisiplin > 0 && bobotMental > 0
                    ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 ring-2 ring-amber-500/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <Sliders className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="font-bold text-xs">3 Aspek (Non-Samapta)</span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  PBB 30%, Disiplin 40%, Mental 30% (Samapta nonaktif).
                </p>
              </div>

              <div
                onClick={() => applyPreset('FULL_TARUNA')}
                className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                  mode === 'FULL_TARUNA' && bobotSamapta > 0
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <Award className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-bold text-xs">Murni (4 Aspek)</span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Samapta 40%, PBB 30%, Disiplin 15%, Mental 15%.
                </p>
              </div>
            </div>
          </div>

          {/* 2. Slider & Toggle Aktif/Nonaktif 4 Pilar Bobot */}
          <div className="bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  Aspek Aktif &amp; Distribusi Bobot (Wajib 100%)
                </span>
                <span className="text-[10px] text-slate-400">
                  Aspek yang dinonaktifkan (0%) otomatis disembunyikan di tabel nilai &amp; sertifikat.
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {!isBobotValid && (
                  <button
                    type="button"
                    onClick={handleAutoBalance}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    Ratakan 100%
                  </button>
                )}
                <span
                  className={`text-xs font-mono font-extrabold px-2 py-0.5 rounded-full ${
                    isBobotValid
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                  }`}
                >
                  Total: {totalBobot}%
                </span>
              </div>
            </div>

            {(
              [
                {
                  key: 'samapta' as const,
                  title: '1. Kesamaptaan Jasmani (Fisik)',
                  desc: 'Lari 12 menit, push-up, sit-up, pull-up, shuttle run.',
                  val: bobotSamapta,
                  setter: setBobotSamapta,
                },
                {
                  key: 'pbb' as const,
                  title: '2. PBB & Tata Upacara Lapangan',
                  desc: 'PBB di tempat, langkah tegap, danton, ketertiban apel.',
                  val: bobotPbb,
                  setter: setBobotPbb,
                },
                {
                  key: 'disiplin' as const,
                  title: '3. Kedisiplinan & Atribut Seragam',
                  desc: 'Kelengkapan atribut, potongan rambut, presensi, tata tertib.',
                  val: bobotDisiplin,
                  setter: setBobotDisiplin,
                },
                {
                  key: 'mental' as const,
                  title: '4. Karakter, Sikap & Budaya Kerja',
                  desc: 'Respek hierarki, budaya 5S/5R, jiwa korsa, integritas.',
                  val: bobotMental,
                  setter: setBobotMental,
                },
              ] as const
            ).map((item) => {
              const isActive = item.val > 0;
              return (
                <div
                  key={item.key}
                  className={`space-y-1.5 transition-opacity ${!isActive ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => handleToggleAspect(item.key, e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      <span
                        className={`font-medium ${
                          isActive
                            ? 'text-slate-700 dark:text-slate-200'
                            : 'text-slate-400 line-through'
                        }`}
                      >
                        {item.title}
                      </span>
                    </label>
                    <span
                      className={`font-mono font-bold ${
                        isActive
                          ? 'text-slate-800 dark:text-slate-200'
                          : 'text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {isActive ? `${item.val}%` : 'NONAKTIF'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    disabled={!isActive}
                    value={item.val}
                    onChange={(e) => item.setter(Number(e.target.value))}
                    className="w-full accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <p className="text-[10px] text-slate-400">{item.desc}</p>
                </div>
              );
            })}
          </div>

          {!isBobotValid && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 rounded-xl flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle size={15} className="shrink-0" />
              <span>Jumlah bobot harus tepat 100% untuk dapat disimpan (selisih: {100 - totalBobot}%).</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
              Batal
            </Button>
            <Button
              type="submit"
              variant="default"
              disabled={!isBobotValid || isSaving}
              className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Skema Penilaian'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
