import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, GraduationCap, Search, X } from 'lucide-react';
import { bpbkSnbpApi, bpbkSnbpQueryKeys, type BkPerguruanTinggi } from '@/api/bpbkSnbp.api';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/utils';

export interface PtnProdiPickerProps {
  ptnValue: string;
  onPtnChange: (value: string) => void;
  prodiValue: string;
  onProdiChange: (value: string) => void;
  ptnLabel?: string;
  prodiLabel?: string;
  ptnPlaceholder?: string;
  prodiPlaceholder?: string;
  required?: boolean;
  disabled?: boolean;
  layout?: 'grid' | 'stack';
  idPrefix?: string;
  className?: string;
}

/**
 * Komponen pemilih Perguruan Tinggi & Program Studi terintegrasi langsung
 * dengan Direktori Master PTN/PTS (4.500+ kampus & 16.500+ prodi).
 * Mendukung pencarian cepat server-side + tetap mengizinkan input bebas bila kampus/prodi belum terdaftar.
 */
export const PtnProdiPicker: React.FC<PtnProdiPickerProps> = React.memo(({
  ptnValue,
  onPtnChange,
  prodiValue,
  onProdiChange,
  ptnLabel,
  prodiLabel,
  ptnPlaceholder = 'Ketik nama / singkatan kampus (mis. ITB, POLBAN, UI)...',
  prodiPlaceholder = 'Ketik atau pilih Program Studi...',
  required = false,
  disabled = false,
  layout = 'grid',
  idPrefix = 'ptn-picker',
  className,
}) => {
  const [ptnOpen, setPtnOpen] = useState(false);
  const [prodiOpen, setProdiOpen] = useState(false);
  const [debouncedPtn, setDebouncedPtn] = useState(ptnValue);
  const [selectedPtnObj, setSelectedPtnObj] = useState<BkPerguruanTinggi | null>(null);

  const ptnBoxRef = useRef<HTMLDivElement>(null);
  const prodiBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedPtn(ptnValue), 220);
    return () => window.clearTimeout(t);
  }, [ptnValue]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ptnBoxRef.current && !ptnBoxRef.current.contains(e.target as Node)) {
        setPtnOpen(false);
      }
      if (prodiBoxRef.current && !prodiBoxRef.current.contains(e.target as Node)) {
        setProdiOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchTerm = debouncedPtn.replace(/\s*\([^)]*\)\s*$/, '').trim();

  const { data: suggestions = [], isFetching } = useQuery({
    queryKey: bpbkSnbpQueryKeys.ptnCatalog({ search: searchTerm, limit: 25 } as any),
    queryFn: () => bpbkSnbpApi.listPtnCatalog({ search: searchTerm || undefined, limit: 25 }),
    enabled: ptnOpen || (!!searchTerm && !selectedPtnObj),
    staleTime: 3 * 60 * 1000,
  });

  // Resolve matched PTN object so Prodi dropdown works even on initial edit values
  const activePtn = useMemo(() => {
    const norm = ptnValue.trim().toLowerCase();
    if (!norm) return null;
    if (selectedPtnObj) {
      const full = selectedPtnObj.singkatan
        ? `${selectedPtnObj.nama} (${selectedPtnObj.singkatan})`
        : selectedPtnObj.nama;
      if (
        full.toLowerCase() === norm ||
        selectedPtnObj.nama.toLowerCase() === norm
      ) {
        return selectedPtnObj;
      }
    }
    return (
      suggestions.find((ptn) => {
        const full = ptn.singkatan ? `${ptn.nama} (${ptn.singkatan})` : ptn.nama;
        return (
          full.toLowerCase() === norm ||
          ptn.nama.toLowerCase() === norm ||
          (ptn.singkatan && ptn.singkatan.toLowerCase() === norm)
        );
      }) || null
    );
  }, [ptnValue, selectedPtnObj, suggestions]);

  const filteredProdi = useMemo(() => {
    const list = activePtn?.Prodi || [];
    const q = prodiValue.trim().toLowerCase();
    if (!q) return list.slice(0, 40);
    return list
      .filter((pr) => {
        const full = `${pr.jenjang} - ${pr.nama}`.toLowerCase();
        return full.includes(q) || pr.nama.toLowerCase().includes(q) || pr.jenjang.toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [activePtn, prodiValue]);

  const handleSelectPtn = (ptn: BkPerguruanTinggi) => {
    const formatted = ptn.singkatan ? `${ptn.nama} (${ptn.singkatan})` : ptn.nama;
    setSelectedPtnObj(ptn);
    onPtnChange(formatted);
    setPtnOpen(false);
  };

  const handleSelectProdi = (jenjang: string, nama: string) => {
    onProdiChange(`${jenjang} - ${nama}`);
    setProdiOpen(false);
  };

  return (
    <div
      className={cn(
        layout === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : 'space-y-2',
        className
      )}
    >
      {/* INPUT KAMPUS */}
      <div className="space-y-1 relative" ref={ptnBoxRef}>
        {ptnLabel && (
          <label htmlFor={`${idPrefix}-ptn`} className="font-bold text-slate-600 dark:text-slate-400 text-xs block">
            {ptnLabel}
          </label>
        )}
        <div className="relative">
          <Input
            id={`${idPrefix}-ptn`}
            type="text"
            value={ptnValue}
            onFocus={() => !disabled && setPtnOpen(true)}
            onChange={(e) => {
              onPtnChange(e.target.value);
              setSelectedPtnObj(null);
              setPtnOpen(true);
            }}
            placeholder={ptnPlaceholder}
            required={required}
            disabled={disabled}
            autoComplete="off"
            className="pr-8"
          />
          {ptnValue && !disabled ? (
            <button
              type="button"
              onClick={() => {
                onPtnChange('');
                setSelectedPtnObj(null);
                setPtnOpen(true);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Hapus pilihan kampus"
            >
              <X size={13} />
            </button>
          ) : (
            <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          )}
        </div>

        {ptnOpen && (
          <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1">
            {isFetching && suggestions.length === 0 ? (
              <div className="px-3 py-2.5 text-[11px] text-slate-400">Mencari di direktori PTN/PTS...</div>
            ) : suggestions.length === 0 ? (
              <div className="px-3 py-2.5 text-[11px] text-slate-400">
                Tidak ditemukan di direktori — Anda tetap bisa mengetik nama kampus secara manual.
              </div>
            ) : (
              suggestions.map((ptn) => (
                <button
                  key={ptn.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectPtn(ptn);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                      <Building2 size={12} className="text-indigo-500 shrink-0" />
                      <span className="truncate">{ptn.nama}</span>
                      {ptn.singkatan && (
                        <span className="text-[10px] font-black px-1 py-0.2 rounded bg-indigo-50 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 shrink-0">
                          {ptn.singkatan}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span className="font-semibold">{ptn.jenis}</span>
                      {ptn.kota && <span>• {ptn.kota}</span>}
                      <span>• {ptn.Prodi?.length || 0} Prodi</span>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* INPUT PROGRAM STUDI */}
      <div className="space-y-1 relative" ref={prodiBoxRef}>
        {prodiLabel && (
          <label htmlFor={`${idPrefix}-prodi`} className="font-bold text-slate-600 dark:text-slate-400 text-xs block">
            {prodiLabel}
          </label>
        )}
        <div className="relative">
          <Input
            id={`${idPrefix}-prodi`}
            type="text"
            value={prodiValue}
            onFocus={() => !disabled && setProdiOpen(true)}
            onChange={(e) => {
              onProdiChange(e.target.value);
              setProdiOpen(true);
            }}
            placeholder={
              activePtn && activePtn.Prodi?.length
                ? `Pilih dari ${activePtn.Prodi.length} Prodi ${activePtn.singkatan || activePtn.nama}...`
                : prodiPlaceholder
            }
            required={required}
            disabled={disabled}
            autoComplete="off"
            className="pr-8"
          />
          {prodiValue && !disabled && (
            <button
              type="button"
              onClick={() => {
                onProdiChange('');
                setProdiOpen(true);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Hapus pilihan prodi"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {prodiOpen && activePtn && filteredProdi.length > 0 && (
          <div className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1">
            {filteredProdi.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectProdi(pr.jenjang, pr.nama);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition flex items-center gap-2 cursor-pointer"
              >
                <GraduationCap size={12} className="text-indigo-500 shrink-0" />
                <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 shrink-0">
                  {pr.jenjang}
                </span>
                <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                  {pr.nama}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

PtnProdiPicker.displayName = 'PtnProdiPicker';
export default PtnProdiPicker;
