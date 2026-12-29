import React, { useState, useMemo } from 'react';
import {
  User,
  Briefcase,
  MapPin,
  RefreshCw,
  X,
  Info,
  Sliders,
  Sparkles,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import type { ReconciledGtk } from '@/api/dapodik.api';

export interface DapodikGtkSyncProgress {
  processed: number;
  total: number;
  successCount: number;
  failedCount: number;
  currentBatch: number;
  totalBatches: number;
  status: 'RUNNING' | 'DONE' | 'ERROR';
  errorMessage?: string;
}

export interface DapodikGtkFieldSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetGtks: ReconciledGtk[];
  onConfirm: (selectedFields: string[]) => void;
  isLoading?: boolean;
  progress?: DapodikGtkSyncProgress | null;
}

type GtkFieldCategory = 'identitas' | 'kepegawaian' | 'kontak_alamat';

interface GtkFieldDef {
  key: string;
  label: string;
  description: string;
  category: GtkFieldCategory;
  isSsot?: boolean;
}

const GTK_CATEGORY_GROUPS: Array<{
  id: GtkFieldCategory;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultExpanded: boolean;
}> = [
  {
    id: 'identitas',
    title: 'Identitas Pokok & Kelahiran',
    subtitle: 'NIP, NUPTK, NIK, gender, TTL, agama, dan nama ibu kandung',
    icon: User,
    defaultExpanded: true,
  },
  {
    id: 'kepegawaian',
    title: 'Kepegawaian & Jabatan',
    subtitle: 'Status kepegawaian, jenis PTK, jabatan, pangkat/golongan, dan pendidikan',
    icon: Briefcase,
    defaultExpanded: true,
  },
  {
    id: 'kontak_alamat',
    title: 'Kontak & Alamat Domisili',
    subtitle: 'Nomor HP/WhatsApp dan alamat domisili PTK',
    icon: MapPin,
    defaultExpanded: true,
  },
];

const AVAILABLE_GTK_FIELDS: GtkFieldDef[] = [
  // Identitas (7 kolom resmi getGtk + 1 opsional)
  { key: 'nip', label: 'NIP (18 Digit)', description: 'Nomor Induk Pegawai resmi PNS/PPPK dari Dapodik (getGtk).', category: 'identitas', isSsot: true },
  { key: 'nuptk', label: 'NUPTK (16 Digit)', description: 'Nomor Unik Pendidik dan Tenaga Kependidikan (getGtk).', category: 'identitas', isSsot: true },
  { key: 'nik', label: 'NIK (16 Digit)', description: 'Nomor Induk Kependudukan PTK sesuai KTP/KK (getGtk).', category: 'identitas', isSsot: true },
  { key: 'jenis_kelamin', label: 'Jenis Kelamin (L/P)', description: 'Jenis kelamin resmi PTK di Dapodik (getGtk).', category: 'identitas', isSsot: true },
  { key: 'tempat_lahir', label: 'Tempat Lahir', description: 'Kota/kabupaten tempat lahir resmi PTK (getGtk).', category: 'identitas', isSsot: true },
  { key: 'tanggal_lahir', label: 'Tanggal Lahir', description: 'Tanggal lahir format YYYY-MM-DD (getGtk).', category: 'identitas', isSsot: true },
  { key: 'agama', label: 'Agama', description: 'Agama PTK sesuai data Dapodik (agama_id_str).', category: 'identitas', isSsot: true },
  { key: 'nama_ibu_kandung', label: 'Nama Ibu Kandung (Opsional)', description: 'Hanya diperbarui jika sumber Dapodik menyediakan nama ibu kandung.', category: 'identitas' },

  // Kepegawaian (6 kolom resmi getGtk)
  { key: 'status_kepegawaian', label: 'Status Kepegawaian', description: 'PNS, PPPK, GTY/PTY, Guru Honor Sekolah (status_kepegawaian_id_str).', category: 'kepegawaian', isSsot: true },
  { key: 'jenis_ptk', label: 'Jenis PTK (Guru / Tendik)', description: 'Klasifikasi Pendidik vs Tenaga Kependidikan (jenis_ptk_id_str).', category: 'kepegawaian', isSsot: true },
  { key: 'jabatan', label: 'Jabatan PTK', description: 'Jabatan fungsional/mapel resmi dari Dapodik (jabatan_ptk_id_str).', category: 'kepegawaian', isSsot: true },
  { key: 'pangkat_golongan', label: 'Pangkat / Golongan', description: 'Pangkat dan golongan ruang terakhir (pangkat_golongan_terakhir).', category: 'kepegawaian', isSsot: true },
  { key: 'pendidikan_terakhir', label: 'Pendidikan Terakhir', description: 'Jenjang pendidikan terakhir PTK (pendidikan_terakhir).', category: 'kepegawaian', isSsot: true },
  { key: 'tmt_guru', label: 'TMT Tugas / Pengangkatan', description: 'Tanggal surat tugas PTK di sekolah (tanggal_surat_tugas).', category: 'kepegawaian', isSsot: true },

  // Kontak & Alamat (Opsional — tidak selalu dikirim oleh WebService getGtk)
  { key: 'no_hp', label: 'No. HP / WhatsApp (Opsional)', description: 'Hanya diperbarui jika tersedia pada payload Dapodik.', category: 'kontak_alamat' },
  { key: 'alamat', label: 'Alamat Domisili (Opsional)', description: 'Hanya diperbarui jika tersedia pada payload Dapodik.', category: 'kontak_alamat' },
];

const ALL_GTK_KEYS = AVAILABLE_GTK_FIELDS.map((f) => f.key);
const SSOT_GTK_KEYS = AVAILABLE_GTK_FIELDS.filter((f) => f.isSsot).map((f) => f.key);
const IDENTITAS_KEYS = AVAILABLE_GTK_FIELDS.filter((f) => f.category === 'identitas').map((f) => f.key);
const KEPEGAWAIAN_KEYS = AVAILABLE_GTK_FIELDS.filter((f) => f.category === 'kepegawaian').map((f) => f.key);

const buildSelectionMap = (keys: string[]): Record<string, boolean> => {
  const set = new Set(keys);
  const map: Record<string, boolean> = {};
  for (const f of AVAILABLE_GTK_FIELDS) {
    map[f.key] = set.has(f.key);
  }
  return map;
};

const isExactSelection = (map: Record<string, boolean>, targetKeys: string[]): boolean => {
  const set = new Set(targetKeys);
  return AVAILABLE_GTK_FIELDS.every((f) => Boolean(map[f.key]) === set.has(f.key));
};

export const DapodikGtkFieldSyncModal: React.FC<DapodikGtkFieldSyncModalProps> = ({
  isOpen,
  onClose,
  targetGtks,
  onConfirm,
  isLoading = false,
  progress = null,
}) => {
  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>(() =>
    buildSelectionMap(SSOT_GTK_KEYS)
  );
  const [expandedGroups, setExpandedGroups] = useState<Record<GtkFieldCategory, boolean>>({
    identitas: true,
    kepegawaian: true,
    kontak_alamat: true,
  });

  const activeFieldKeys = useMemo(
    () => AVAILABLE_GTK_FIELDS.filter((f) => Boolean(selectedFields[f.key])).map((f) => f.key),
    [selectedFields]
  );

  const activeFieldLabels = useMemo(
    () => AVAILABLE_GTK_FIELDS.filter((f) => Boolean(selectedFields[f.key])).map((f) => f.label),
    [selectedFields]
  );

  if (!isOpen) return null;

  const toggleField = (key: string) => {
    setSelectedFields((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleGroupExpand = (catId: GtkFieldCategory) => {
    setExpandedGroups((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const toggleGroupAll = (catId: GtkFieldCategory, e: React.MouseEvent) => {
    e.stopPropagation();
    const groupFields = AVAILABLE_GTK_FIELDS.filter((f) => f.category === catId);
    const allChecked = groupFields.every((f) => Boolean(selectedFields[f.key]));
    setSelectedFields((prev) => {
      const next = { ...prev };
      for (const f of groupFields) {
        next[f.key] = !allChecked;
      }
      return next;
    });
  };

  const allCheckedGlobal = activeFieldKeys.length === AVAILABLE_GTK_FIELDS.length;
  const toggleAllGlobal = () => {
    setSelectedFields(buildSelectionMap(allCheckedGlobal ? [] : ALL_GTK_KEYS));
  };

  const isSsotPreset = isExactSelection(selectedFields, SSOT_GTK_KEYS);
  const isAllPreset = isExactSelection(selectedFields, ALL_GTK_KEYS);
  const isIdentitasPreset = isExactSelection(selectedFields, IDENTITAS_KEYS);
  const isKepegawaianPreset = isExactSelection(selectedFields, KEPEGAWAIAN_KEYS);
  const isCustomMode = !isSsotPreset && !isAllPreset && !isIdentitasPreset && !isKepegawaianPreset;

  const handleSubmit = (e?: React.MouseEvent | React.FormEvent) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (activeFieldKeys.length === 0) {
      toast.warning('Pilih setidaknya 1 kolom data GTK untuk diperbarui.');
      return;
    }
    onConfirm(activeFieldKeys);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-snug">
                Pilih Kolom Data GTK yang Ingin Diperbarui
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tarik data terkelompok dari Dapodik ke Absenta untuk{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">{targetGtks.length} GTK / Guru</strong>.
                <span className="hidden sm:inline"> Kolom kosong di Dapodik tidak akan menimpa data Absenta.</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading || progress?.status === 'RUNNING'}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        {progress ? (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex flex-col items-center text-center space-y-2">
              <div
                className={cn(
                  'w-12 h-12 rounded-2xl flex items-center justify-center border shadow-xs',
                  progress.status === 'DONE'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                    : progress.status === 'ERROR'
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                    : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
                )}
              >
                {progress.status === 'DONE' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : progress.status === 'ERROR' ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <RefreshCw className="w-6 h-6 animate-spin" />
                )}
              </div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                {progress.status === 'DONE'
                  ? 'Pembaruan Data GTK Dapodik Selesai!'
                  : progress.status === 'ERROR'
                  ? 'Sinkronisasi Terhenti Sebagian'
                  : 'Sedang Memperbarui Data Guru & Tendik...'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                {progress.status === 'DONE'
                  ? `Seluruh ${progress.total} GTK telah diproses (${activeFieldKeys.length} kolom terpilih).`
                  : progress.status === 'ERROR'
                  ? progress.errorMessage || 'Terjadi kendala pada sebagian batch sinkronisasi.'
                  : `Memproses batch ${progress.currentBatch} dari ${progress.totalBatches}. Mohon jangan tutup halaman ini.`}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                  {progress.processed} / {progress.total} GTK
                </span>
                <span className="text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
                  {progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0}%
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden border border-slate-200/70 dark:border-slate-700">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-300 ease-out',
                    progress.status === 'DONE'
                      ? 'bg-emerald-500'
                      : progress.status === 'ERROR'
                      ? 'bg-rose-500'
                      : 'bg-indigo-600'
                  )}
                  style={{
                    width: `${progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0}%`,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/50 text-center">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 block">Berhasil</span>
                <span className="text-lg font-black text-emerald-800 dark:text-emerald-200 tabular-nums">
                  {progress.successCount}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-800/50 text-center">
                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 block">Gagal</span>
                <span className="text-lg font-black text-rose-800 dark:text-rose-200 tabular-nums">
                  {progress.failedCount}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 text-center">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">Sisa</span>
                <span className="text-lg font-black text-slate-800 dark:text-slate-100 tabular-nums">
                  {Math.max(0, progress.total - progress.processed)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 overflow-y-auto space-y-4">
            {/* Master Checkbox & Preset Bar */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allCheckedGlobal}
                    onChange={toggleAllGlobal}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span>Centang Semua Kolom ({AVAILABLE_GTK_FIELDS.length})</span>
                </label>
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                  {activeFieldKeys.length} dari {AVAILABLE_GTK_FIELDS.length} kolom aktif
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedFields(buildSelectionMap(SSOT_GTK_KEYS))}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                    isSsotPreset
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  )}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{SSOT_GTK_KEYS.length} Kolom Resmi getGtk</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFields(buildSelectionMap(ALL_GTK_KEYS))}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                    isAllPreset
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  )}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Semua Biodata &amp; Kepegawaian ({ALL_GTK_KEYS.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFields(buildSelectionMap(IDENTITAS_KEYS))}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                    isIdentitasPreset
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  )}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Hanya Identitas &amp; TTL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFields(buildSelectionMap(KEPEGAWAIAN_KEYS))}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                    isKepegawaianPreset
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  )}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Hanya Kepegawaian</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFields(buildSelectionMap([]))}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                    isCustomMode
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  )}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Kosongkan / Kustom</span>
                </button>
              </div>
            </div>

            {/* Category Accordion Blocks */}
            {GTK_CATEGORY_GROUPS.map((group) => {
              const Icon = group.icon;
              const fields = AVAILABLE_GTK_FIELDS.filter((f) => f.category === group.id);
              const checkedCount = fields.filter((f) => Boolean(selectedFields[f.key])).length;
              const allGroupChecked = checkedCount === fields.length;
              const expanded = expandedGroups[group.id];

              return (
                <div
                  key={group.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleGroupExpand(group.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') toggleGroupExpand(group.id);
                    }}
                    className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3 cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={allGroupChecked}
                        onChange={() => {}}
                        onClick={(e) => toggleGroupAll(group.id, e)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                      />
                      <Icon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                            {group.title}
                          </span>
                          <span className="px-1.5 py-0.2 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                            {checkedCount}/{fields.length}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {group.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => toggleGroupAll(group.id, e)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                          allGroupChecked
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700'
                        )}
                      >
                        {allGroupChecked ? 'Batal Semua' : 'Pilih Semua'}
                      </button>
                      {expanded ? (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-slate-100 dark:border-slate-800">
                      {fields.map((f) => {
                        const checked = Boolean(selectedFields[f.key]);
                        return (
                          <label
                            key={f.key}
                            className={cn(
                              'p-3 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer select-none',
                              checked
                                ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/25'
                                : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleField(f.key)}
                              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                  {f.label}
                                </span>
                                {f.isSsot && (
                                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">
                                    SSOT Wajib
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {f.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Target GTK Preview */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-500" />
                <span>Target Pembaruan ({targetGtks.length} GTK / Guru):</span>
              </div>
              <div className="flex flex-wrap gap-1 text-[11px] text-slate-500">
                {targetGtks.slice(0, 5).map((g) => (
                  <span
                    key={g.id}
                    className="bg-white dark:bg-slate-700 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600"
                  >
                    {g.nama}
                  </span>
                ))}
                {targetGtks.length > 5 && (
                  <span className="text-slate-400 self-center">
                    +{targetGtks.length - 5} GTK lainnya
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
            <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="truncate">
              {progress ? (
                progress.status === 'RUNNING' ? (
                  <span>Sinkronisasi per batch 25 GTK sedang berjalan...</span>
                ) : (
                  <span>
                    Selesai: <strong>{progress.successCount} berhasil</strong>
                    {progress.failedCount > 0 ? `, ${progress.failedCount} gagal` : ''}.
                  </span>
                )
              ) : activeFieldKeys.length === 0 ? (
                <span className="text-rose-500 font-bold">Pilih minimal 1 kolom data</span>
              ) : (
                <span>
                  <strong>{activeFieldKeys.length} kolom</strong> terpilih:{' '}
                  {activeFieldLabels.slice(0, 3).join(', ')}
                  {activeFieldLabels.length > 3 ? ` +${activeFieldLabels.length - 3} lainnya` : ''}
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {progress ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={onClose}
                disabled={progress.status === 'RUNNING'}
                className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                <span>{progress.status === 'RUNNING' ? 'Memproses...' : 'Selesai & Tutup'}</span>
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isLoading}>
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleSubmit}
                  disabled={isLoading || activeFieldKeys.length === 0}
                  className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  <RefreshCw className={cn('w-3.5 h-3.5', isLoading && 'animate-spin')} />
                  <span>{isLoading ? 'Memperbarui...' : `Perbarui ${targetGtks.length} GTK`}</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
