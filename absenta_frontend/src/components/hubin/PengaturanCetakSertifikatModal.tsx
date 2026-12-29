import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SlidersHorizontal,
  X,
  RotateCcw,
  Check,
  Palette,
  Upload,
  Trash2,
  LayoutTemplate,
  Loader2,
  Plus,
  PenTool,
  Calendar,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { hubinApi } from '../../api/hubin.api';
import { toast } from 'sonner';
import type { SertifikatCustomLayout } from './sertifikat-editor/sertifikatLayoutSchema';
import {
  PKL_SIG_PRESETS,
  PKL_BACK_SIG_PRESETS,
  type PklSigPresetId,
  type PklBackSigPresetId,
  type PklCustomSignerSlot,
} from './PklSignaturesBlock';

export type { PklSigPresetId, PklBackSigPresetId, PklCustomSignerSlot };

export type SertifikatTemplateVariant =
  | 'CLASSIC_FORMAL'
  | 'CLASSIC_EXTENDED'
  | 'MODERN_NAVY_GOLD'
  | 'CUSTOM_BLANKO'
  | 'CUSTOM_LAYOUT';

export const SERTIFIKAT_VARIANT_LABELS: Record<SertifikatTemplateVariant, string> = {
  CLASSIC_FORMAL: 'Klasik Dinas (Formal)',
  CLASSIC_EXTENDED: 'Klasik Lengkap (Redaksi & NISN)',
  MODERN_NAVY_GOLD: 'Modern Navy-Gold',
  CUSTOM_BLANKO: 'Blanko Kustom (Gambar)',
  CUSTOM_LAYOUT: 'Desain Bebas (Visual Editor)',
};

export interface SertifikatPklPrintSettings {
  templateVariant: SertifikatTemplateVariant;
  customLayout?: SertifikatCustomLayout;
  sigPreset?: PklSigPresetId;
  customSigners?: PklCustomSignerSlot[];
  backSigPreset?: PklBackSigPresetId;
  backCustomSigners?: PklCustomSignerSlot[];
  accentPrimary: string;
  accentSecondary: string;
  accentGold: string;
  showWatermark: boolean;
  showDefaultKop: boolean;
  customFrontBg?: string;
  customBackBg?: string;
  customPaddingTop?: number;
  customPaddingX?: number;
  customIntroText?: string;
  customFooterNote?: string;
  showLogoKanan: boolean;
  showLogoKiri: boolean;
  showDudiName: boolean;
  showPicName: boolean;
  overrideJabatan?: string;
  overrideTanggalTerbit?: string;
  overrideDurasiJp?: string;
  overrideKepalaSekolah?: string;
  overrideNipKepala?: string;
}

export const SERTIFIKAT_SETTINGS_KEY = 'absenta_sertifikat_settings';

export const DEFAULT_SERTIFIKAT_SETTINGS: SertifikatPklPrintSettings = {
  templateVariant: 'CLASSIC_FORMAL',
  sigPreset: '1_PIHAK_KEPSEK',
  customSigners: [],
  backSigPreset: '1_PIHAK_DUDI',
  backCustomSigners: [],
  accentPrimary: '#16325C',
  accentSecondary: '#0284C7',
  accentGold: '#A6863B',
  showWatermark: true,
  showDefaultKop: true,
  customFrontBg: '',
  customBackBg: '',
  customPaddingTop: 12,
  customPaddingX: 14,
  customIntroText: '',
  customFooterNote: '',
  showLogoKanan: true,
  showLogoKiri: true,
  showDudiName: true,
  showPicName: true,
  overrideJabatan: '',
  overrideTanggalTerbit: '',
  overrideDurasiJp: '',
  overrideKepalaSekolah: '',
  overrideNipKepala: '',
};

const COLOR_PRESETS = [
  { id: 'navy-gold', label: 'Navy & Emas', primary: '#16325C', secondary: '#0284C7', gold: '#A6863B' },
  { id: 'emerald-gold', label: 'Emerald', primary: '#064E3B', secondary: '#059669', gold: '#B48A3E' },
  { id: 'maroon-gold', label: 'Maroon', primary: '#6B1D2A', secondary: '#B91C1C', gold: '#B59449' },
  { id: 'slate-blue', label: 'Slate', primary: '#1E293B', secondary: '#2563EB', gold: '#64748B' },
];

type SettingsTabId = 'design' | 'signatures' | 'issuer';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'design', label: 'Desain & Kop', icon: LayoutTemplate },
  { id: 'signatures', label: 'Tanda Tangan', icon: PenTool },
  { id: 'issuer', label: 'Terbit & Pejabat', icon: Calendar },
];

export const mergeSertifikatSettings = (
  tenantConfig?: Partial<SertifikatPklPrintSettings> | null
): SertifikatPklPrintSettings => {
  const local = getStoredSertifikatSettings();
  if (!tenantConfig || typeof tenantConfig !== 'object') return local;
  return {
    ...DEFAULT_SERTIFIKAT_SETTINGS,
    ...local,
    ...tenantConfig,
  };
};

export const getStoredSertifikatSettings = (): SertifikatPklPrintSettings => {
  try {
    const raw = localStorage.getItem(SERTIFIKAT_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_SERTIFIKAT_SETTINGS, ...JSON.parse(raw) };
    }
    const legacyLogoKanan = localStorage.getItem('absenta_sertifikat_logo_kanan') === 'true';
    const legacyPicName = localStorage.getItem('absenta_sertifikat_show_pic_name') !== 'false';
    return {
      ...DEFAULT_SERTIFIKAT_SETTINGS,
      showLogoKanan: legacyLogoKanan,
      showPicName: legacyPicName,
    };
  } catch {
    return DEFAULT_SERTIFIKAT_SETTINGS;
  }
};

export const saveStoredSertifikatSettings = (settings: SertifikatPklPrintSettings) => {
  try {
    localStorage.setItem(SERTIFIKAT_SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem('absenta_sertifikat_logo_kanan', String(settings.showLogoKanan));
    localStorage.setItem('absenta_sertifikat_show_pic_name', String(settings.showPicName));
  } catch (e) {
    console.error('Failed to save sertifikat settings to localStorage:', e);
  }
};

const compressBlankoImage = (file: File, maxWidth = 1600): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        // JPEG 0.85 menjaga ketajaman A4 landscape sambil menjaga ukuran ~120-250KB
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar blangko'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal mengunggah file gambar'));
    reader.readAsDataURL(file);
  });
};

interface SettingSwitchRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: () => void;
}

const SettingSwitchRow: React.FC<SettingSwitchRowProps> = ({ label, hint, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-2.5">
    <div className="min-w-0">
      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{label}</div>
      {hint && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{hint}</p>}
    </div>
    <button
      type="button"
      onClick={onChange}
      aria-pressed={checked}
      className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
        checked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <div
        className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

interface BlankoUploadSlotProps {
  title: string;
  emptyLabel: string;
  buttonLabel: string;
  imageUrl?: string;
  onClear: () => void;
  onSelectFile: (file?: File | null) => void;
}

const BlankoUploadSlot: React.FC<BlankoUploadSlotProps> = ({
  title,
  emptyLabel,
  buttonLabel,
  imageUrl,
  onClear,
  onSelectFile,
}) => (
  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 space-y-2">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">{title}</span>
      {imageUrl && (
        <button
          type="button"
          onClick={onClear}
          className="text-rose-500 hover:text-rose-600 text-[11px] flex items-center gap-0.5 cursor-pointer"
        >
          <Trash2 size={11} /> Hapus
        </button>
      )}
    </div>
    {imageUrl ? (
      <img src={imageUrl} alt={title} className="w-full h-20 object-cover rounded-lg border border-slate-200" />
    ) : (
      <div className="w-full h-20 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[11px] text-slate-400">
        {emptyLabel}
      </div>
    )}
    <label className="block w-full text-center py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer transition-colors">
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => onSelectFile(e.target.files?.[0])}
      />
      {buttonLabel}
    </label>
  </div>
);

interface PengaturanCetakSertifikatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSettings: SertifikatPklPrintSettings;
  onSave: (newSettings: SertifikatPklPrintSettings) => void;
  onOpenVisualEditor?: () => void;
  /** ID Tahun Pelajaran agar template terikat per konteks akademik */
  tahunPelajaranId?: string;
  /** Label Tahun Pelajaran untuk badge konteks di header modal (opsional) */
  tahunAjaranLabel?: string;
  defaultData?: {
    namaSekolah?: string;
    kepalaSekolah?: string;
    nipKepala?: string;
    tanggalTerbit?: string;
    durasiJp?: string;
    mitraNama?: string;
    picJabatan?: string;
  };
}

export const PengaturanCetakSertifikatModal: React.FC<PengaturanCetakSertifikatModalProps> = ({
  isOpen,
  onClose,
  currentSettings,
  onSave,
  onOpenVisualEditor,
  tahunPelajaranId,
  tahunAjaranLabel,
  defaultData,
}) => {
  const queryClient = useQueryClient();
  const [formState, setFormState] = useState<SertifikatPklPrintSettings>(currentSettings);
  const [activeTab, setActiveTab] = useState<SettingsTabId>('design');
  const [isSaving, setIsSaving] = useState(false);

  // SSOT DB-First per Tahun Pelajaran: selalu tarik konfigurasi terbaru sesuai konteks TP
  const { data: globalHubinSettings } = useQuery({
    queryKey: ['hubin-settings-global', tahunPelajaranId || 'active'],
    queryFn: () => hubinApi.getSettings(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
    enabled: isOpen,
    staleTime: 30 * 1000,
  });

  useEffect(() => {
    if (isOpen) {
      const dbConfig = globalHubinSettings?.sertifikatTemplateConfig;
      if (dbConfig && typeof dbConfig === 'object') {
        setFormState({ ...DEFAULT_SERTIFIKAT_SETTINGS, ...currentSettings, ...dbConfig });
      } else {
        setFormState({ ...DEFAULT_SERTIFIKAT_SETTINGS, ...currentSettings });
      }
    }
  }, [isOpen, currentSettings, globalHubinSettings?.sertifikatTemplateConfig]);

  if (!isOpen) return null;

  const handleToggle = (key: keyof SertifikatPklPrintSettings) => {
    setFormState((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleInputChange = (key: keyof SertifikatPklPrintSettings, val: string | number) => {
    setFormState((prev) => ({
      ...prev,
      [key]: val,
    }));
  };

  const handleUploadBg = async (target: 'customFrontBg' | 'customBackBg', file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar PNG atau JPG');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Ukuran file maksimal 10 MB');
      return;
    }
    try {
      const compressed = await compressBlankoImage(file, 1600);
      setFormState((prev) => ({
        ...prev,
        templateVariant: 'CUSTOM_BLANKO',
        [target]: compressed,
      }));
      toast.success(
        target === 'customFrontBg'
          ? 'Blangko Halaman Depan dimuat!'
          : 'Blangko Halaman Belakang dimuat!'
      );
    } catch (e: any) {
      toast.error(e?.message || 'Gagal memproses gambar blangko');
    }
  };

  const handleReset = () => {
    setFormState(DEFAULT_SERTIFIKAT_SETTINGS);
    toast.info('Pengaturan dikembalikan ke setelan default');
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      saveStoredSertifikatSettings(formState);
      const effectiveTpId = tahunPelajaranId || globalHubinSettings?.tahun_pelajaran_id || undefined;
      // Persist ke DB tenant terikat per Tahun Pelajaran agar arsip angkatan lama tidak berubah
      try {
        await hubinApi.updateSettings({
          ...(effectiveTpId ? { tahun_pelajaran_id: effectiveTpId } : {}),
          sertifikatTemplateConfig: formState,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['hubin-settings-global'] }),
          queryClient.invalidateQueries({ queryKey: ['hubin-settings-summary'] }),
          queryClient.invalidateQueries({ queryKey: ['hubin-settings'] }),
          queryClient.invalidateQueries({ queryKey: ['hubin-sertifikat-data'] }),
          queryClient.invalidateQueries({ queryKey: ['sertifikat-pkl-data'] }),
        ]);
        toast.success(
          tahunAjaranLabel
            ? `Template sertifikat TP ${tahunAjaranLabel} disimpan permanen ke server!`
            : 'Pengaturan & template sertifikat disimpan permanen ke server!'
        );
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 403) {
          toast.warning('Hanya tersimpan lokal di browser ini. Hubungi Admin/Hubin untuk mengubah template resmi sekolah.');
        } else {
          toast.warning('Gagal menyimpan ke server — perubahan sementara tersimpan lokal di browser ini.');
        }
      }
      onSave(formState);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const isModernOrCustom =
    formState.templateVariant === 'MODERN_NAVY_GOLD' || formState.templateVariant === 'CUSTOM_BLANKO';

  const updateCustomSignerField = (
    listKey: 'customSigners' | 'backCustomSigners',
    slotId: string,
    patch: Partial<PklCustomSignerSlot>
  ) => {
    setFormState((prev) => ({
      ...prev,
      [listKey]: (prev[listKey] || []).map((s) => (s.id === slotId ? { ...s, ...patch } : s)),
    }));
  };

  const renderCustomSignerListEditor = (listKey: 'customSigners' | 'backCustomSigners') => {
    const signers = formState[listKey] || [];
    if (signers.length === 0) return null;

    return (
      <div className="space-y-2 pt-2">
        {signers.map((slot, idx) => (
          <div
            key={slot.id}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Penandatangan #{idx + 1}
              </span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(slot.showTitimangsa)}
                    onChange={(e) =>
                      updateCustomSignerField(listKey, slot.id, { showTitimangsa: e.target.checked })
                    }
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Titimangsa
                </label>
                {signers.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setFormState((prev) => ({
                        ...prev,
                        [listKey]: (prev[listKey] || []).filter((s) => s.id !== slot.id),
                      }))
                    }
                    className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                    title="Hapus penandatangan"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input
                type="text"
                placeholder="Prefix (mis. Mengetahui,)"
                value={slot.headerPrefix}
                onChange={(e) =>
                  updateCustomSignerField(listKey, slot.id, { headerPrefix: e.target.value })
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="Jabatan (mis. Instruktur Lapangan,)"
                value={slot.roleTitle}
                onChange={(e) =>
                  updateCustomSignerField(listKey, slot.id, { roleTitle: e.target.value })
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="Nama Lengkap Pejabat"
                value={slot.personName}
                onChange={(e) =>
                  updateCustomSignerField(listKey, slot.id, { personName: e.target.value })
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="NIP / Keterangan (opsional)"
                value={slot.nip}
                onChange={(e) => updateCustomSignerField(listKey, slot.id, { nip: e.target.value })}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        ))}
      </div>
    );
  };

  const handleAddManualSigner = (isBack: boolean) => {
    setFormState((prev) => {
      if (isBack) {
        const currentList =
          prev.backSigPreset === 'CUSTOM' && prev.backCustomSigners && prev.backCustomSigners.length > 0
            ? [...prev.backCustomSigners]
            : [
                {
                  id: `bsig-${Date.now()}-1`,
                  headerPrefix: '',
                  roleTitle: prev.overrideJabatan || defaultData?.picJabatan || 'Instruktur / Pembimbing Lapangan,',
                  personName: '',
                  nip: '',
                  showTitimangsa: true,
                },
              ];
        if (currentList.length >= 4) return prev;
        currentList.push({
          id: `bsig-${Date.now()}-${currentList.length + 1}`,
          headerPrefix: 'Mengetahui,',
          roleTitle: 'Guru Pembimbing PKL,',
          personName: '',
          nip: '',
          showTitimangsa: false,
        });
        return { ...prev, backSigPreset: 'CUSTOM', backCustomSigners: currentList };
      }

      const currentList =
        prev.sigPreset === 'CUSTOM' && prev.customSigners && prev.customSigners.length > 0
          ? [...prev.customSigners]
          : [
              {
                id: `sig-${Date.now()}-1`,
                headerPrefix: '',
                roleTitle: 'Kepala Sekolah,',
                personName: prev.overrideKepalaSekolah || defaultData?.kepalaSekolah || '',
                nip:
                  prev.overrideNipKepala || defaultData?.nipKepala
                    ? `NIP. ${prev.overrideNipKepala || defaultData?.nipKepala}`
                    : '',
                showTitimangsa: true,
              },
            ];
      if (currentList.length >= 4) return prev;
      currentList.push({
        id: `sig-${Date.now()}-${currentList.length + 1}`,
        headerPrefix: 'Mengetahui,',
        roleTitle: 'Wakasek Bidang Hubin / Kemitraan,',
        personName: '',
        nip: '',
        showTitimangsa: false,
      });
      return { ...prev, sigPreset: 'CUSTOM', customSigners: currentList };
    });
  };

  const renderPresetSection = <T extends string>(opts: {
    title: string;
    presets: Array<{ id: T; label: string; desc: string }>;
    value: T;
    isBack: boolean;
    onSelect: (nextId: T) => void;
    children?: React.ReactNode;
  }) => {
    const activePreset = opts.presets.find((p) => p.id === opts.value) || opts.presets[0];
    const customList = opts.isBack ? formState.backCustomSigners : formState.customSigners;

    return (
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{opts.title}</span>
          <button
            type="button"
            disabled={(customList?.length || 0) >= 4 && opts.value === 'CUSTOM'}
            onClick={() => handleAddManualSigner(opts.isBack)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 disabled:opacity-40 cursor-pointer transition-colors"
          >
            <Plus size={12} />
            Tambah Manual
          </button>
        </div>

        <select
          value={opts.value}
          onChange={(e) => opts.onSelect(e.target.value as T)}
          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
        >
          {opts.presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>

        {activePreset && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{activePreset.desc}</p>
        )}

        {opts.value === 'CUSTOM' &&
          renderCustomSignerListEditor(opts.isBack ? 'backCustomSigners' : 'customSigners')}

        {opts.children}
      </div>
    );
  };

  const frontPresetVal = (formState.sigPreset || '1_PIHAK_KEPSEK') as PklSigPresetId;
  const backPresetVal = (formState.backSigPreset || '1_PIHAK_DUDI') as PklBackSigPresetId;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-settings-title"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
              <SlidersHorizontal size={16} />
            </div>
            <div>
              <h3 id="modal-settings-title" className="text-slate-900 dark:text-white font-bold text-sm">
                Pengaturan Sertifikat PKL
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Desain sertifikat, kop surat, dan format penandatangan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Clean Segmented Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            {SETTINGS_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon size={13} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {activeTab === 'design' && (
            <>
              {/* Varian Template (2x2 clean grid) */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Varian Template
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'CLASSIC_FORMAL' as const, title: 'Klasik Dinas', desc: 'Hitam-putih resmi' },
                    { id: 'CLASSIC_EXTENDED' as const, title: 'Klasik Lengkap', desc: 'Redaksi lengkap, NISN & Waktu PKL' },
                    { id: 'MODERN_NAVY_GOLD' as const, title: 'Modern Elegan', desc: 'Bingkai & tabel modern' },
                    { id: 'CUSTOM_BLANKO' as const, title: 'Blangko Custom', desc: 'Unggah desain sendiri' },
                    { id: 'CUSTOM_LAYOUT' as const, title: 'Desain Bebas', desc: 'Editor tata letak A4' },
                  ].map((v) => {
                    const selected = formState.templateVariant === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handleInputChange('templateVariant', v.id)}
                        className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-white">{v.title}</div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {v.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formState.templateVariant === 'CUSTOM_LAYOUT' && (
                <div className="rounded-xl p-3.5 border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                      Visual Editor Kanvas A4
                    </div>
                    <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                      {formState.customLayout
                        ? `Aktif: "${formState.customLayout.name}"`
                        : 'Belum ada layout kustom tersimpan'}
                    </p>
                  </div>
                  {onOpenVisualEditor && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onClose();
                        onOpenVisualEditor();
                      }}
                      className="h-8 px-3 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                    >
                      <LayoutTemplate size={13} />
                      Buka Editor
                    </Button>
                  )}
                </div>
              )}

              {isModernOrCustom && (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3.5 space-y-3">
                  {/* Palet Warna Ringkas */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Palette size={13} className="text-slate-400" />
                      Palet Warna
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {COLOR_PRESETS.map((preset) => {
                        const active =
                          formState.accentPrimary === preset.primary &&
                          formState.accentSecondary === preset.secondary;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setFormState((p) => ({
                                ...p,
                                accentPrimary: preset.primary,
                                accentSecondary: preset.secondary,
                                accentGold: preset.gold,
                              }))
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition-all ${
                              active
                                ? 'border-indigo-600 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: preset.primary }} />
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: preset.gold }} />
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Color Pickers inline */}
                  <div className="flex items-center gap-3 pt-1">
                    {[
                      { label: 'Utama', key: 'accentPrimary' as const, val: formState.accentPrimary },
                      { label: 'Aksen', key: 'accentSecondary' as const, val: formState.accentSecondary },
                      { label: 'Ornamen', key: 'accentGold' as const, val: formState.accentGold },
                    ].map((c) => (
                      <label
                        key={c.key}
                        className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <input
                          type="color"
                          value={c.val}
                          onChange={(e) => handleInputChange(c.key, e.target.value)}
                          className="w-5 h-5 rounded border border-slate-200 cursor-pointer bg-transparent"
                        />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="divide-y divide-slate-200/70 dark:divide-slate-700/40 border-t border-slate-200/70 dark:border-slate-700/40">
                    <SettingSwitchRow
                      label="Watermark Logo Sekolah"
                      checked={Boolean(formState.showWatermark)}
                      onChange={() => handleToggle('showWatermark')}
                    />
                    <SettingSwitchRow
                      label="Tampilkan Kop Surat Sistem"
                      checked={formState.showDefaultKop !== false}
                      onChange={() => handleToggle('showDefaultKop')}
                    />
                  </div>

                  {formState.templateVariant === 'CUSTOM_BLANKO' && (
                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/40 space-y-2.5">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Upload size={13} className="text-slate-400" />
                        Blangko A4 Landscape (PNG/JPG)
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <BlankoUploadSlot
                          title="Halaman Depan"
                          emptyLabel="Belum ada gambar"
                          buttonLabel="Pilih File Depan"
                          imageUrl={formState.customFrontBg}
                          onClear={() => handleInputChange('customFrontBg', '')}
                          onSelectFile={(f) => handleUploadBg('customFrontBg', f)}
                        />
                        <BlankoUploadSlot
                          title="Halaman Belakang"
                          emptyLabel="Ikut Depan / Polos"
                          buttonLabel="Pilih File Belakang"
                          imageUrl={formState.customBackBg}
                          onClear={() => handleInputChange('customBackBg', '')}
                          onSelectFile={(f) => handleUploadBg('customBackBg', f)}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex justify-between">
                            <span>Margin Atas/Bawah</span>
                            <span className="font-mono text-indigo-600">{formState.customPaddingTop ?? 12} mm</span>
                          </label>
                          <input
                            type="range"
                            min={6}
                            max={40}
                            value={formState.customPaddingTop ?? 12}
                            onChange={(e) => handleInputChange('customPaddingTop', Number(e.target.value))}
                            className="w-full accent-indigo-600"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex justify-between">
                            <span>Margin Kiri/Kanan</span>
                            <span className="font-mono text-indigo-600">{formState.customPaddingX ?? 14} mm</span>
                          </label>
                          <input
                            type="range"
                            min={8}
                            max={36}
                            value={formState.customPaddingX ?? 14}
                            onChange={(e) => handleInputChange('customPaddingX', Number(e.target.value))}
                            className="w-full accent-indigo-600"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/40">
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block mb-1">
                        Kalimat Pembuka Nama
                      </label>
                      <input
                        type="text"
                        placeholder="Diberikan dengan bangga kepada:"
                        value={formState.customIntroText || ''}
                        onChange={(e) => handleInputChange('customIntroText', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block mb-1">
                        Catatan Kaki Sertifikat
                      </label>
                      <input
                        type="text"
                        placeholder="Catatan kaki opsional..."
                        value={formState.customFooterNote || ''}
                        onChange={(e) => handleInputChange('customFooterNote', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Kop Surat Halaman Depan */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3.5 divide-y divide-slate-100 dark:divide-slate-800">
                <SettingSwitchRow
                  label="Logo Kanan (Logo Sekolah)"
                  hint="Tampilkan logo sekolah di kanan kop surat halaman depan"
                  checked={Boolean(formState.showLogoKanan)}
                  onChange={() => handleToggle('showLogoKanan')}
                />
                <SettingSwitchRow
                  label="Logo Kiri (Logo Daerah / Pemda)"
                  hint="Tampilkan logo instansi daerah di kiri kop surat"
                  checked={formState.showLogoKiri !== false}
                  onChange={() => handleToggle('showLogoKiri')}
                />
              </div>
            </>
          )}

          {activeTab === 'signatures' && (
            <div className="space-y-3.5">
              {renderPresetSection({
                title: 'Tanda Tangan Halaman Depan (Piagam)',
                presets: PKL_SIG_PRESETS,
                value: frontPresetVal,
                isBack: false,
                onSelect: (id) =>
                  setFormState((prev) => ({
                    ...prev,
                    sigPreset: id,
                    ...(id === 'CUSTOM' && (!prev.customSigners || prev.customSigners.length === 0)
                      ? {
                          customSigners: [
                            {
                              id: `sig-${Date.now()}-1`,
                              headerPrefix: '',
                              roleTitle: 'Kepala Sekolah,',
                              personName: prev.overrideKepalaSekolah || defaultData?.kepalaSekolah || '',
                              nip:
                                prev.overrideNipKepala || defaultData?.nipKepala
                                  ? `NIP. ${prev.overrideNipKepala || defaultData?.nipKepala}`
                                  : '',
                              showTitimangsa: true,
                            },
                          ],
                        }
                      : {}),
                  })),
              })}

              {renderPresetSection({
                title: 'Tanda Tangan Halaman Belakang (Daftar Nilai)',
                presets: PKL_BACK_SIG_PRESETS,
                value: backPresetVal,
                isBack: true,
                onSelect: (id) =>
                  setFormState((prev) => ({
                    ...prev,
                    backSigPreset: id,
                    ...(id === 'CUSTOM' && (!prev.backCustomSigners || prev.backCustomSigners.length === 0)
                      ? {
                          backCustomSigners: [
                            {
                              id: `bsig-${Date.now()}-1`,
                              headerPrefix: '',
                              roleTitle:
                                prev.overrideJabatan ||
                                defaultData?.picJabatan ||
                                'Instruktur / Pembimbing Lapangan,',
                              personName: '',
                              nip: '',
                              showTitimangsa: true,
                            },
                          ],
                        }
                      : {}),
                  })),
                children: (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/40 divide-y divide-slate-200/70 dark:divide-slate-700/40">
                    <SettingSwitchRow
                      label="Cetak Nama PIC di Atas Garis TTD"
                      hint="Matikan bila ingin area tanda tangan polos untuk penulisan nama basah"
                      checked={Boolean(formState.showPicName)}
                      onChange={() => handleToggle('showPicName')}
                    />
                    <SettingSwitchRow
                      label="Tampilkan Nama DUDI / Instansi pada TTD"
                      checked={Boolean(formState.showDudiName)}
                      onChange={() => handleToggle('showDudiName')}
                    />
                    <div className="pt-2.5">
                      <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block mb-1">
                        Override Label Jabatan Mitra (Opsional)
                      </label>
                      <input
                        type="text"
                        placeholder={`Default: ${defaultData?.picJabatan || 'Pimpinan / Pembimbing Lapangan'}`}
                        value={formState.overrideJabatan || ''}
                        onChange={(e) => handleInputChange('overrideJabatan', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                ),
              })}
            </div>
          )}

          {activeTab === 'issuer' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-200">
                <strong>Override Opsional:</strong> Kosongkan kolom di bawah agar otomatis mengikuti slot resmi per Tahun Pelajaran di <strong>Pusat Pengaturan Hubin → Nomor Surat &amp; Sertifikat</strong>.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Tanggal &amp; Tempat Terbit
                  </label>
                  <input
                    type="text"
                    placeholder={defaultData?.tanggalTerbit || 'Purwakarta, 22 Desember 2025'}
                    value={formState.overrideTanggalTerbit || ''}
                    onChange={(e) => handleInputChange('overrideTanggalTerbit', e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Durasi JP (Jam Pelajaran)
                  </label>
                  <input
                    type="text"
                    placeholder={defaultData?.durasiJp || '792'}
                    value={formState.overrideDurasiJp || ''}
                    onChange={(e) => handleInputChange('overrideDurasiJp', e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Nama Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    placeholder={defaultData?.kepalaSekolah || 'Nama Kepala Sekolah'}
                    value={formState.overrideKepalaSekolah || ''}
                    onChange={(e) => handleInputChange('overrideKepalaSekolah', e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    NIP Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    placeholder={defaultData?.nipKepala || '19711102...'}
                    value={formState.overrideNipKepala || ''}
                    onChange={(e) => handleInputChange('overrideNipKepala', e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-3 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white flex items-center gap-1.5 cursor-pointer font-medium"
          >
            <RotateCcw size={13} />
            Reset Default
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isSaving}
              onClick={handleSave}
              className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Simpan Pengaturan
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
