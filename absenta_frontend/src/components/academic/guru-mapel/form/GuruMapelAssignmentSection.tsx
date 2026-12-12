import React, { useMemo, useState } from 'react';
import { Search, CheckSquare, Square } from 'lucide-react';
import { Label } from '../../../ui/Label';
import { Controller } from 'react-hook-form';
import { cn } from '../../../../lib/utils';
import { GuruSelect, MapelSelect, JurusanSelect } from '../../../../components/common';

interface GuruMapelAssignmentSectionProps {
  control: any;
  errors: any;
  guruOptions?: any[];
  mapelOptions?: any[];
  jurusanOptions?: any[];
  kelasOptions?: any[];
  scopeMode: 'GLOBAL' | 'JURUSAN' | 'KELAS';
  setScopeMode: (val: 'GLOBAL' | 'JURUSAN' | 'KELAS') => void;
  scopeJurusanId: string;
  setScopeJurusanId: (val: string) => void;
  scopeKelasIds: string[];
  setScopeKelasIds: React.Dispatch<React.SetStateAction<string[]>>;
  loading: boolean;
}

export const GuruMapelAssignmentSection = React.memo<GuruMapelAssignmentSectionProps>(({
  control,
  errors,
  kelasOptions = [],
  scopeMode,
  setScopeMode,
  scopeJurusanId,
  setScopeJurusanId,
  scopeKelasIds,
  setScopeKelasIds,
  loading
}) => {
  const [kelasSearch, setKelasSearch] = useState('');

  const filteredKelasOptions = useMemo(() => {
    const q = kelasSearch.trim().toLowerCase();
    if (!q) return kelasOptions;
    return kelasOptions.filter((k) => {
      const label = String(k.label || k.nama_kelas || '').toLowerCase();
      return label.includes(q);
    });
  }, [kelasOptions, kelasSearch]);

  const toggleKelas = (kelasId: string) => {
    setScopeKelasIds((prev) =>
      prev.includes(kelasId) ? prev.filter((id) => id !== kelasId) : [...prev, kelasId]
    );
  };

  const selectAllFiltered = () => {
    const filteredIds = filteredKelasOptions.map((k) => String(k.value || k.id)).filter(Boolean);
    setScopeKelasIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
  };
  return (
    <div className="flex flex-col gap-5 overflow-visible">
      <div className="space-y-2 group">
        <div className="flex items-center justify-between px-1">
          <Label htmlFor="guru_id" className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-tighter">
            Pilih Guru <span className="text-rose-500">*</span>
          </Label>
        </div>
        <Controller
          name="guru_id"
          control={control}
          render={({ field }) => (
            <GuruSelect
              id="guru_id"
              value={field.value}
              onValueChange={field.onChange}
              placeholder="-- Cari & Pilih Guru Pendidik --"
              disabled={loading}
              triggerClassName={`h-10 text-[13px] font-bold tracking-tight bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 focus:ring-1 focus:ring-blue-500/30 transition-all rounded-xl ${errors.guru_id ? 'border-red-500' : ''}`}
            />
          )}
        />
        {errors.guru_id && (
          <p className="text-[10px] font-bold text-red-500 mt-1 px-1">{errors.guru_id.message}</p>
        )}
      </div>

      <div className="space-y-2 group">
        <div className="flex items-center justify-between px-1">
          <Label htmlFor="mapel_id" className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-tighter">
            Mata Pelajaran <span className="text-rose-500">*</span>
          </Label>
        </div>
        <Controller
          name="mapel_id"
          control={control}
          render={({ field }) => (
            <MapelSelect
              id="mapel_id"
              value={field.value}
              onValueChange={field.onChange}
              placeholder="-- Cari & Pilih Mata Pelajaran --"
              disabled={loading}
              triggerClassName={`h-10 text-[13px] font-bold tracking-tight bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 focus:ring-1 focus:ring-blue-500/30 transition-all rounded-xl ${errors.mapel_id ? 'border-red-500' : ''}`}
            />
          )}
        />
        {errors.mapel_id && (
          <p className="text-[10px] font-bold text-red-500 mt-1 px-1">{errors.mapel_id.message}</p>
        )}
      </div>

      {/* Scope Plotting Selection */}
      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 rounded-xl space-y-2">
        <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-tighter block">
          Cakupan Plotting Mengajar
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScopeMode('GLOBAL')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
              scopeMode === 'GLOBAL'
                ? "bg-slate-800 text-white shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
            )}
          >
            Global (Semua Kelas)
          </button>
          <button
            type="button"
            onClick={() => setScopeMode('JURUSAN')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
              scopeMode === 'JURUSAN'
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
            )}
          >
            Khusus Jurusan
          </button>
          <button
            type="button"
            onClick={() => setScopeMode('KELAS')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
              scopeMode === 'KELAS'
                ? "bg-purple-600 text-white shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
            )}
          >
            Khusus Rombel
          </button>
        </div>

        {scopeMode === 'JURUSAN' && (
          <div className="pt-1">
            <JurusanSelect
              value={scopeJurusanId}
              onValueChange={(val) => setScopeJurusanId(val)}
              placeholder="-- Pilih Target Jurusan --"
              triggerClassName="h-10 text-[13px] font-bold tracking-tight rounded-xl"
            />
          </div>
        )}

        {scopeMode === 'KELAS' && (
          <div className="pt-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={kelasSearch}
                  onChange={(e) => setKelasSearch(e.target.value)}
                  placeholder="Cari rombel / tingkat..."
                  disabled={loading}
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-purple-500/40"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  disabled={loading || filteredKelasOptions.length === 0}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 disabled:opacity-50"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setScopeKelasIds([])}
                  disabled={loading || scopeKelasIds.length === 0}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Reset ({scopeKelasIds.length})
                </button>
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
              {filteredKelasOptions.length === 0 ? (
                <p className="text-xs text-slate-400 col-span-full text-center py-3">
                  Tidak ada kelas yang cocok.
                </p>
              ) : (
                filteredKelasOptions.map((k) => {
                  const id = String(k.value || k.id);
                  const checked = scopeKelasIds.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleKelas(id)}
                      disabled={loading}
                      className={cn(
                        'flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold border transition-all',
                        checked
                          ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-400 text-purple-800 dark:text-purple-200'
                          : 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      )}
                    >
                      {checked ? (
                        <CheckSquare className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">{k.label || k.nama_kelas}</span>
                    </button>
                  );
                })
              )}
            </div>
            <p className="text-[11px] text-slate-500 px-1">
              Terpilih <span className="font-bold text-purple-600">{scopeKelasIds.length}</span> rombel — sistem akan membuat plotting terpisah untuk setiap rombel.
            </p>
          </div>
        )}
      </div>
    </div>
  );
});

GuruMapelAssignmentSection.displayName = 'GuruMapelAssignmentSection';
