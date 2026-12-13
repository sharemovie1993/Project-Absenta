import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useGuruOptions, useSiswaOptions } from '@/components/common';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import {
  Loader2,
  Search,
  Crown,
  CheckSquare,
  Square,
  Tag,
  Edit3,
  X,
  UserPlus,
  Check
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TopologyNodeData } from './types';
import { getAssignmentFlagsForPosition } from '@/config/assignmentFlags';

export interface LiveNodeEditorSavePayload {
  value: string;
  label: string;
  is_leader?: boolean;
  assignment_flag?: string;
  custom_title?: string;
}

interface LiveNodeEditorProps {
  node: TopologyNodeData | null | undefined;
  onSave: (val: LiveNodeEditorSavePayload) => Promise<void>;
  onClose: () => void;
  onAddMember?: (node: TopologyNodeData) => void;
  anchorEl?: HTMLElement | null;
}

export const LiveNodeEditor: React.FC<LiveNodeEditorProps> = React.memo(({
  node,
  onSave,
  onClose,
  onAddMember
}) => {
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');

  const roleCode = String(node?.data?.roleCode || '').toUpperCase();
  const availableFlags = useMemo(() => getAssignmentFlagsForPosition(roleCode), [roleCode]);

  const [selectedFlag, setSelectedFlag] = useState<string>(() => node?.data?.assignmentFlag || '');
  const [isLeader, setIsLeader] = useState<boolean>(() => Boolean(node?.data?.isLeader));
  const [customTitle, setCustomTitle] = useState<string>(() => node?.data?.customTitle || '');

  const inputRef = useRef<HTMLInputElement>(null);

  const isSiswa = roleCode === 'PETUGAS_KELAS';
  const PENDIDIK_ONLY_ROLES = ['WALIKELAS', 'KAPROG', 'KABENG', 'PEMBINA_ESKUL'];
  const jenisPtk = PENDIDIK_ONLY_ROLES.includes(roleCode) ? 'PENDIDIK' : 'ALL';

  const { options: guruOptions, isLoading: searchingGuru } = useGuruOptions({ jenisPtk });
  const { options: siswaOptions, isLoading: searchingSiswa } = useSiswaOptions({
    kelasId: isSiswa ? node?.data?.kelas_id : undefined,
    onlyActive: true
  });

  const rawOptions = isSiswa ? siswaOptions : guruOptions;
  const searching = isSiswa ? searchingSiswa : searchingGuru;

  const [displayLimit, setDisplayLimit] = useState(40);

  useEffect(() => {
    setDisplayLimit(40);
  }, [query]);

  const filteredOptions = useMemo(() => {
    if (!query.trim()) return rawOptions;
    const q = query.toLowerCase();
    return rawOptions.filter((o) => o.label.toLowerCase().includes(q));
  }, [rawOptions, query]);

  const options = useMemo(() => filteredOptions.slice(0, displayLimit), [filteredOptions, displayLimit]);

  const handleScrollList = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
      if (scrollHeight - (scrollTop + clientHeight) < 40) {
        setDisplayLimit((prev) => (prev >= filteredOptions.length ? prev : prev + 40));
      }
    },
    [filteredOptions.length]
  );

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
  }, []);

  const handleFlagChange = (flagCode: string) => {
    setSelectedFlag(flagCode);
    const def = availableFlags.find((f) => f.flag === flagCode);
    if (def) {
      setIsLeader(def.isLeader);
    }
  };

  const handleSelect = useCallback(
    async (val: string, label: string) => {
      if (saving || !node) return;
      setSaving(true);
      try {
        const isSlot = Boolean(node.data?.isSlot);
        const finalIsLeader = isSlot ? Boolean(node.data?.isLeader) : isLeader;
        const finalFlag = isSlot ? node.data?.assignmentFlag || selectedFlag : selectedFlag;
        const finalTitle = isSlot ? node.data?.customTitle || customTitle.trim() : customTitle.trim();

        await onSave({
          value: val,
          label,
          is_leader: finalIsLeader,
          assignment_flag: finalFlag || undefined,
          custom_title: finalTitle || undefined
        });
      } catch (err) {
        console.error('Gagal menyimpan:', err);
      } finally {
        setSaving(false);
      }
    },
    [saving, node, onSave, isLeader, selectedFlag, customTitle]
  );

  if (!node) return null;

  const isUnassigned = Boolean(node.data?.isUnassigned);
  const isAddingNew = Boolean(node.data?.isAddingNew);
  const currentOccupantName = !isUnassigned && !isAddingNew ? node.subLabel : null;
  const canAddCompanion =
    Boolean(onAddMember) &&
    !isUnassigned &&
    !isAddingNew &&
    Boolean(node.data?.realStrukturId) &&
    ['PEMBINA_ESKUL', 'BPBK', 'GERBANG', 'WALIKELAS', 'KAPROG', 'KABENG'].includes(roleCode);

  const renderFlagConfiguration = () => {
    if (node?.data?.isSlot) {
      const isLeaderSlot = Boolean(node?.data?.isLeader);
      return (
        <div className="px-5 py-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900/50 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={cn(
                'w-6 h-6 rounded-md flex items-center justify-center shrink-0',
                isLeaderSlot ? 'bg-amber-500 text-white' : 'bg-indigo-600 text-white'
              )}
            >
              {isLeaderSlot ? <Crown size={13} /> : <Tag size={12} />}
            </div>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
              {isLeaderSlot ? 'Formasi Koordinator' : 'Formasi Sub-Bidang'}: {node.label}
            </span>
          </div>
        </div>
      );
    }

    if (availableFlags.length === 0) return null;

    return (
      <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Tag size={11} className="text-indigo-500" />
              Sub-Bidang / Tugas Khusus
            </label>
            <select
              value={selectedFlag}
              onChange={(e) => handleFlagChange(e.target.value)}
              className="w-full text-xs font-semibold px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="">— Standar Jabatan —</option>
              {availableFlags.map((f) => (
                <option key={f.flag} value={f.flag}>
                  {f.label} {f.isLeader ? '(Koordinator)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Edit3 size={11} className="text-slate-500" />
              Gelar / Nama Tugas (Opsional)
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Contoh: Koordinator P5"
              className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsLeader(!isLeader)}
          className={cn(
            'flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all',
            isLeader
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-400'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
          )}
        >
          {isLeader ? (
            <CheckSquare size={13} className="text-amber-600 dark:text-amber-400" />
          ) : (
            <Square size={13} className="text-slate-400" />
          )}
          <Crown size={12} className={isLeader ? 'text-amber-500' : 'text-slate-400'} />
          <span>Tandai sebagai Pimpinan Utama / Koordinator</span>
        </button>
      </div>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">
              {isAddingNew ? 'Tambah Anggota Jabatan' : 'Penugasan Jabatan'}
            </span>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {node.label || 'Pilih Personil'}
            </h3>

            {currentOccupantName && (
              <div className="mt-2.5 flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70">
                <div className="flex items-center gap-2 min-w-0">
                  <PersonPhoto
                    name={currentOccupantName}
                    foto={node.data?.foto}
                    variant="circle"
                    size="sm"
                  />
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block leading-tight">Saat ini diisi oleh</span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate block">
                      {currentOccupantName}
                    </span>
                  </div>
                </div>
                {canAddCompanion && (
                  <button
                    type="button"
                    onClick={() => onAddMember?.(node)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-2xs transition-colors"
                  >
                    <UserPlus size={12} />
                    <span>+ Pendamping</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg transition-colors"
            aria-label="Tutup modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Sub-bidang config */}
        {renderFlagConfiguration()}

        {/* Search Bar */}
        <div className="relative flex items-center px-5 h-12 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Search size={16} className="text-slate-400 mr-3 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={handleSearchChange}
            placeholder={isSiswa ? 'Cari nama atau NIS siswa...' : 'Cari nama atau NIP guru...'}
            className="bg-transparent border-none outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 w-full"
            autoComplete="off"
          />
          {saving && <Loader2 size={16} className="animate-spin text-indigo-600 ml-2 shrink-0" />}
        </div>

        {/* Options List with PersonPhoto */}
        <div
          onScroll={handleScrollList}
          className="overflow-y-auto custom-scrollbar p-3 flex-1 max-h-[48vh] space-y-1.5 bg-slate-50/40 dark:bg-slate-950/30"
        >
          {searching ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2">
              <Loader2 size={24} className="animate-spin text-indigo-500" />
              <span className="text-xs font-semibold text-slate-500">Memuat daftar personil...</span>
            </div>
          ) : options.length === 0 ? (
            <div className="py-10 text-center bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
              <p className="text-xs font-bold text-slate-400">Personil tidak ditemukan</p>
            </div>
          ) : (
            <>
              {options.map((opt) => {
                const raw = opt.raw as any;
                const displayName = raw?.nama_guru || raw?.nama_siswa || opt.label;
                const subCode = raw?.nip
                  ? `NIP: ${raw.nip}`
                  : raw?.nis
                  ? `NIS: ${raw.nis}`
                  : raw?.jenis_ptk === 'TENAGA_KEPENDIDIKAN'
                  ? 'Tenaga Kependidikan'
                  : 'Pendidik';
                const isCurrent = Boolean(
                  currentOccupantName &&
                    displayName &&
                    currentOccupantName.toLowerCase() === String(displayName).toLowerCase()
                );

                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={saving}
                    onClick={() => handleSelect(opt.value, opt.label)}
                    className={cn(
                      'group flex items-center justify-between gap-3 px-3.5 py-2.5 w-full text-left transition-all rounded-xl border',
                      isCurrent
                        ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-900 border-slate-200/70 dark:border-slate-800 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <PersonPhoto
                        name={displayName}
                        foto={raw?.foto}
                        variant="circle"
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate block">
                          {displayName}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate block">
                          {subCode}
                        </span>
                      </div>
                    </div>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                        <Check size={13} />
                        Terpasang
                      </span>
                    )}
                  </button>
                );
              })}
              {filteredOptions.length > options.length && (
                <div className="py-2 text-center text-[11px] font-semibold text-slate-400">
                  Scroll ke bawah untuk memuat ({filteredOptions.length - options.length} lagi)...
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
});

LiveNodeEditor.displayName = 'LiveNodeEditor';
