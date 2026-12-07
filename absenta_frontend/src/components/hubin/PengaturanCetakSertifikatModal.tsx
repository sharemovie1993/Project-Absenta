import React, { useState, useEffect } from 'react';
import {
  SlidersHorizontal,
  X,
  Building2,
  ShieldCheck,
  UserCheck,
  RotateCcw,
  Check,
  Calendar,
  Clock,
  User,
  FileCheck2,
  Sparkles,
  Palette,
  Image as ImageIcon,
  Upload,
  Trash2,
  LayoutTemplate,
  Type,
  Loader2,
  Plus,
  PenTool,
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
  | 'MODERN_NAVY_GOLD'
  | 'CUSTOM_BLANKO'
  | 'CUSTOM_LAYOUT';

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
  { id: 'emerald-gold', label: 'Emerald & Emas', primary: '#064E3B', secondary: '#059669', gold: '#B48A3E' },
  { id: 'maroon-gold', label: 'Maroon & Emas', primary: '#6B1D2A', secondary: '#B91C1C', gold: '#B59449' },
  { id: 'slate-blue', label: 'Slate & Biru', primary: '#1E293B', secondary: '#2563EB', gold: '#64748B' },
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

interface PengaturanCetakSertifikatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSettings: SertifikatPklPrintSettings;
  onSave: (newSettings: SertifikatPklPrintSettings) => void;
  onOpenVisualEditor?: () => void;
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
  defaultData,
}) => {
  const [formState, setFormState] = useState<SertifikatPklPrintSettings>(currentSettings);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFormState({ ...DEFAULT_SERTIFIKAT_SETTINGS, ...currentSettings });
    }
  }, [isOpen, currentSettings]);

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
          ? 'Background blangko Halaman Depan berhasil dimuat!'
          : 'Background blangko Halaman Belakang berhasil dimuat!'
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
      // Persist ke DB tenant agar berlaku untuk seluruh operator/admin/kaprog sekolah
      try {
        await hubinApi.updateSettings({ sertifikatTemplateConfig: formState });
        toast.success('Pengaturan & template sertifikat disimpan untuk seluruh sekolah!');
      } catch {
        // Fallback jika role non-admin (mis. siswa/pembimbing tanpa izin ubah setting global)
        toast.success('Pengaturan cetak sertifikat disimpan secara lokal!');
      }
      onSave(formState);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const isModernOrCustom =
    formState.templateVariant === 'MODERN_NAVY_GOLD' || formState.templateVariant === 'CUSTOM_BLANKO';

  /**
   * Merender editor daftar penandatangan kustom yang dipakai ulang untuk Piagam Depan & Halaman Belakang.
   */
  const renderCustomSignerListEditor = (listKey: 'customSigners' | 'backCustomSigners') => {
    const signers = formState[listKey] || [];
    return (
      <div className="space-y-2.5 pt-1">
        {signers.map((slot, idx) => (
          <div
            key={slot.id}
            className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                Penandatangan #{idx + 1}
              </span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(slot.showTitimangsa)}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        [listKey]: (prev[listKey] || []).map((s) =>
                          s.id === slot.id ? { ...s, showTitimangsa: e.target.checked } : s
                        ),
                      }))
                    }
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Tampilkan Titimangsa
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
                    className="p-1 rounded text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer"
                    title="Hapus penandatangan"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Prefix (mis. Mengetahui, / Diverifikasi oleh,)"
                value={slot.headerPrefix}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    [listKey]: (prev[listKey] || []).map((s) =>
                      s.id === slot.id ? { ...s, headerPrefix: e.target.value } : s
                    ),
                  }))
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="Jabatan (mis. Instruktur Lapangan,)"
                value={slot.roleTitle}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    [listKey]: (prev[listKey] || []).map((s) =>
                      s.id === slot.id ? { ...s, roleTitle: e.target.value } : s
                    ),
                  }))
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="Nama Lengkap Pejabat"
                value={slot.personName}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    [listKey]: (prev[listKey] || []).map((s) =>
                      s.id === slot.id ? { ...s, personName: e.target.value } : s
                    ),
                  }))
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="NIP / Keterangan (opsional)"
                value={slot.nip}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    [listKey]: (prev[listKey] || []).map((s) =>
                      s.id === slot.id ? { ...s, nip: e.target.value } : s
                    ),
                  }))
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh] animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-settings-title"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <SlidersHorizontal size={20} />
            </div>
            <div>
              <h3 id="modal-settings-title" className="text-slate-900 dark:text-white font-bold text-base flex items-center gap-2">
                Pengaturan & Template Sertifikat PKL
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih varian desain bawaan, unggah blangko sekolah sendiri, dan atur tanda tangan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-white dark:bg-slate-900">
          {/* Section 0: Varian Template Desain */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <LayoutTemplate size={15} />
              <span>Varian Template Desain Sertifikat</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Option 1: CLASSIC_FORMAL */}
              <button
                type="button"
                onClick={() => handleInputChange('templateVariant', 'CLASSIC_FORMAL')}
                className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                  formState.templateVariant === 'CLASSIC_FORMAL'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="h-12 rounded-lg bg-white border border-slate-300 mb-2.5 p-1.5 flex flex-col justify-between">
                  <div className="h-1.5 w-full bg-slate-800 rounded-xs" />
                  <div className="space-y-1">
                    <div className="h-1 w-2/3 mx-auto bg-slate-600 rounded-xs" />
                    <div className="h-1 w-1/2 mx-auto bg-slate-300 rounded-xs" />
                  </div>
                  <div className="flex justify-between items-end">
                    <div className="w-3 h-4 border border-slate-400 bg-slate-100" />
                    <div className="w-6 h-1 bg-slate-500" />
                  </div>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Klasik Dinas</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  Format resmi hitam-putih dengan kotak pasfoto 3×4.
                </p>
              </button>

              {/* Option 2: MODERN_NAVY_GOLD */}
              <button
                type="button"
                onClick={() => handleInputChange('templateVariant', 'MODERN_NAVY_GOLD')}
                className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer relative ${
                  formState.templateVariant === 'MODERN_NAVY_GOLD'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span className="absolute -top-2 right-2 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold uppercase tracking-wide flex items-center gap-0.5 shadow-xs">
                  <Sparkles size={9} /> Baru
                </span>
                <div
                  className="h-12 rounded-lg bg-white mb-2.5 p-1.5 flex flex-col justify-between relative overflow-hidden"
                  style={{ border: `2px double ${formState.accentPrimary}` }}
                >
                  <div className="h-1 w-full rounded-xs" style={{ backgroundColor: formState.accentPrimary }} />
                  <div className="space-y-1 text-center">
                    <div className="h-1.5 w-1/2 mx-auto rounded-xs" style={{ backgroundColor: formState.accentPrimary }} />
                    <div className="h-1 w-2/3 mx-auto rounded-xs" style={{ backgroundColor: formState.accentSecondary }} />
                  </div>
                  <div className="h-1 w-full rounded-xs opacity-60" style={{ backgroundColor: formState.accentGold }} />
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Modern Elegan</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  Bingkai Navy-Gold, watermark logo, tabel nilai modern.
                </p>
              </button>

              {/* Option 3: CUSTOM_BLANKO */}
              <button
                type="button"
                onClick={() => handleInputChange('templateVariant', 'CUSTOM_BLANKO')}
                className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                  formState.templateVariant === 'CUSTOM_BLANKO'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="h-12 rounded-lg bg-gradient-to-br from-sky-50 via-white to-amber-50 border border-dashed border-indigo-400 mb-2.5 flex items-center justify-center text-indigo-600">
                  <ImageIcon size={20} />
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Blangko Custom</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  Unggah desain blangko Canva/Corel milik sekolah sendiri.
                </p>
              </button>

              {/* Option 4: CUSTOM_LAYOUT (Visual Editor) */}
              <button
                type="button"
                onClick={() => handleInputChange('templateVariant', 'CUSTOM_LAYOUT')}
                className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer relative ${
                  formState.templateVariant === 'CUSTOM_LAYOUT'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span className="absolute -top-2 right-2 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-bold uppercase tracking-wide flex items-center gap-0.5 shadow-xs">
                  Visual Editor
                </span>
                <div className="h-12 rounded-lg bg-gradient-to-br from-indigo-50 via-white to-violet-50 border border-indigo-300 mb-2.5 flex items-center justify-center text-indigo-600">
                  <LayoutTemplate size={20} />
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Desain Bebas (JSON)</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  Geser & atur posisi bebas tiap elemen di kanvas A4.
                </p>
              </button>
            </div>

            {formState.templateVariant === 'CUSTOM_LAYOUT' && (
              <div className="bg-indigo-50/80 dark:bg-indigo-950/30 rounded-xl p-4 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    Mode Tata Letak Bebas (Tersimpan di Database Sekolah)
                  </div>
                  <p className="text-[11px] text-indigo-700/90 dark:text-indigo-300/90">
                    {formState.customLayout
                      ? `Template aktif: "${formState.customLayout.name}" (${formState.customLayout.front.elements.length} elemen depan, ${formState.customLayout.back.elements.length} elemen belakang).`
                      : 'Belum ada layout kustom tersimpan — buka Visual Editor untuk mulai menyusun atau memuat preset.'}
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
                    className="h-8 px-3 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    <LayoutTemplate size={14} />
                    Buka Visual Editor
                  </Button>
                )}
              </div>
            )}

            {/* Panel Kustomisasi Warna & Watermark (Modern & Custom) */}
            {isModernOrCustom && (
              <div className="bg-slate-50/80 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Palette size={14} className="text-indigo-500" />
                    Palet Warna Tema
                  </div>
                  <div className="flex flex-wrap gap-1.5">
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
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1.5 cursor-pointer transition-all ${
                            active
                              ? 'border-indigo-600 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.primary }} />
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.gold }} />
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Pickers */}
                <div className="grid grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <input
                      type="color"
                      value={formState.accentPrimary}
                      onChange={(e) => handleInputChange('accentPrimary', e.target.value)}
                      className="w-5 h-5 rounded border-0 cursor-pointer bg-transparent"
                    />
                    <span>Utama</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <input
                      type="color"
                      value={formState.accentSecondary}
                      onChange={(e) => handleInputChange('accentSecondary', e.target.value)}
                      className="w-5 h-5 rounded border-0 cursor-pointer bg-transparent"
                    />
                    <span>Nama/Aksen</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <input
                      type="color"
                      value={formState.accentGold}
                      onChange={(e) => handleInputChange('accentGold', e.target.value)}
                      className="w-5 h-5 rounded border-0 cursor-pointer bg-transparent"
                    />
                    <span>Ornamen</span>
                  </label>
                </div>

                {/* Toggle Watermark & Default Kop */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-700/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Watermark Logo Sekolah
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggle('showWatermark')}
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                        formState.showWatermark ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                          formState.showWatermark ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Tampilkan Kop Surat Sistem
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggle('showDefaultKop')}
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                        formState.showDefaultKop !== false ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                          formState.showDefaultKop !== false ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Custom Blanko Upload Controls */}
                {formState.templateVariant === 'CUSTOM_BLANKO' && (
                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/40 space-y-3">
                    <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <Upload size={14} />
                      Unggah Gambar Blangko A4 Landscape (PNG / JPG)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Ekspor desain bingkai/kop dari Canva atau CorelDRAW (kosong tanpa nama siswa) rasio A4 Landscape (297×210 mm). Jika blangko sudah memuat kop surat, matikan opsi <strong>Tampilkan Kop Surat Sistem</strong> di atas.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Front BG */}
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            Blangko Halaman Depan
                          </span>
                          {formState.customFrontBg && (
                            <button
                              type="button"
                              onClick={() => handleInputChange('customFrontBg', '')}
                              className="text-rose-500 hover:text-rose-600 text-[11px] flex items-center gap-0.5 cursor-pointer"
                            >
                              <Trash2 size={12} /> Hapus
                            </button>
                          )}
                        </div>
                        {formState.customFrontBg ? (
                          <img
                            src={formState.customFrontBg}
                            alt="Preview Blangko Depan"
                            className="w-full h-24 object-cover rounded-lg border border-slate-200"
                          />
                        ) : (
                          <div className="w-full h-24 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[11px] text-slate-400">
                            Belum ada gambar
                          </div>
                        )}
                        <label className="block w-full text-center py-1.5 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer transition-colors">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => handleUploadBg('customFrontBg', e.target.files?.[0])}
                          />
                          Pilih File Depan
                        </label>
                      </div>

                      {/* Back BG */}
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            Blangko Halaman Belakang
                          </span>
                          {formState.customBackBg && (
                            <button
                              type="button"
                              onClick={() => handleInputChange('customBackBg', '')}
                              className="text-rose-500 hover:text-rose-600 text-[11px] flex items-center gap-0.5 cursor-pointer"
                            >
                              <Trash2 size={12} /> Hapus
                            </button>
                          )}
                        </div>
                        {formState.customBackBg ? (
                          <img
                            src={formState.customBackBg}
                            alt="Preview Blangko Belakang"
                            className="w-full h-24 object-cover rounded-lg border border-slate-200"
                          />
                        ) : (
                          <div className="w-full h-24 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[11px] text-slate-400">
                            Otomatis ikut Depan / Polos
                          </div>
                        )}
                        <label className="block w-full text-center py-1.5 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer transition-colors">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => handleUploadBg('customBackBg', e.target.files?.[0])}
                          />
                          Pilih File Belakang
                        </label>
                      </div>
                    </div>

                    {/* Margin Offset Sliders */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex justify-between">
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
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex justify-between">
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

                {/* Custom Redaksi Opsional */}
                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/40 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Type size={12} className="text-slate-400" />
                      Kalimat Pembuka Nama
                    </label>
                    <input
                      type="text"
                      placeholder="Diberikan dengan bangga kepada:"
                      value={formState.customIntroText || ''}
                      onChange={(e) => handleInputChange('customIntroText', e.target.value)}
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Type size={12} className="text-slate-400" />
                      Catatan Kaki Sertifikat
                    </label>
                    <input
                      type="text"
                      placeholder="Sertifikat ini merupakan bagian yang tidak terpisahkan dari Ijazah..."
                      value={formState.customFooterNote || ''}
                      onChange={(e) => handleInputChange('customFooterNote', e.target.value)}
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 1: Pengaturan Tanda Tangan Mitra (Halaman Belakang) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <Building2 size={15} />
              <span>Tanda Tangan & Mitra (Halaman Belakang / Nilai)</span>
            </div>

            <div className="bg-slate-50/80 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800 space-y-4">
              {/* Toggle Nama PIC / Polos */}
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                    <UserCheck size={16} className="text-blue-600 dark:text-blue-400" />
                    Nama PIC / Pimpinan di Atas Garis TTD
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Pilih apakah nama penanggung jawab dicetak di atas garis atau <strong className="text-slate-700 dark:text-slate-200">dipoloskan/kosong</strong> untuk tanda tangan dan penulisan nama basah.
                  </p>
                </div>
                <div className="flex bg-slate-200/80 dark:bg-slate-950 p-1 rounded-xl border border-slate-300/80 dark:border-slate-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFormState((p) => ({ ...p, showPicName: true }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      formState.showPicName
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-blue-600 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Tampil (ON)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormState((p) => ({ ...p, showPicName: false }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      !formState.showPicName
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Polos (OFF)
                  </button>
                </div>
              </div>

              {/* Toggle Nama DUDI */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/40 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                    <Building2 size={16} className="text-emerald-600 dark:text-emerald-400" />
                    Nama DUDI / Instansi pada TTD
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Mencantumkan nama perusahaan mitra di bawah teks <em>Penanggung Jawab Perusahaan / Instansi</em> (1 baris).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggle('showDudiName')}
                  className={`w-12 h-6 rounded-full p-1 transition-colors relative shrink-0 cursor-pointer ${
                    formState.showDudiName ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                  aria-pressed={formState.showDudiName}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                      formState.showDudiName ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Input Override Label Jabatan */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/40 space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                  Override Label Jabatan di Bawah Garis (Opsional)
                </label>
                <input
                  type="text"
                  placeholder={`Default: ${defaultData?.picJabatan || 'Pimpinan / Pembimbing Lapangan'}`}
                  value={formState.overrideJabatan || ''}
                  onChange={(e) => handleInputChange('overrideJabatan', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  Kosongkan untuk menggunakan jabatan otomatis dari data penempatan DUDI.
                </p>
              </div>

              {/* Sub-section: Preset TTD & Penandatangan Manual (Halaman Belakang / Daftar Nilai) */}
              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-700/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    <PenTool size={14} />
                    <span>Preset TTD &amp; Penandatangan Manual (Halaman Belakang)</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={(formState.backCustomSigners?.length || 0) >= 4 && formState.backSigPreset === 'CUSTOM'}
                    onClick={() => {
                      setFormState((prev) => {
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
                        return {
                          ...prev,
                          backSigPreset: 'CUSTOM',
                          backCustomSigners: currentList,
                        };
                      });
                    }}
                    className="h-7 px-2.5 text-[11px] font-bold gap-1 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300"
                  >
                    <Plus size={13} />
                    Tambah TTD Manual
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PKL_BACK_SIG_PRESETS.map((preset) => {
                    const active = (formState.backSigPreset || '1_PIHAK_DUDI') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            backSigPreset: preset.id,
                            ...(preset.id === 'CUSTOM' && (!prev.backCustomSigners || prev.backCustomSigners.length === 0)
                              ? {
                                  backCustomSigners: [
                                    {
                                      id: `bsig-${Date.now()}-1`,
                                      headerPrefix: '',
                                      roleTitle: prev.overrideJabatan || defaultData?.picJabatan || 'Instruktur / Pembimbing Lapangan,',
                                      personName: '',
                                      nip: '',
                                      showTitimangsa: true,
                                    },
                                  ],
                                }
                              : {}),
                          }))
                        }
                        className={`text-left p-2.5 rounded-xl border-2 transition-all cursor-pointer ${
                          active
                            ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-white">{preset.label}</div>
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {preset.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {formState.backSigPreset === 'CUSTOM' && renderCustomSignerListEditor('backCustomSigners')}
              </div>
            </div>
          </div>

          {/* Section 2: Kop Surat & Logo (Halaman Depan) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <ShieldCheck size={15} />
              <span>Kop Surat & Logo Sekolah (Halaman Depan)</span>
            </div>

            <div className="bg-slate-50/80 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800 space-y-4">
              {/* Toggle Logo Kanan */}
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                    <ShieldCheck size={16} className="text-indigo-600 dark:text-indigo-400" />
                    Logo Kanan (Logo Sekolah)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Menampilkan logo sekolah di sebelah kanan kop surat resmi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggle('showLogoKanan')}
                  className={`w-12 h-6 rounded-full p-1 transition-colors relative shrink-0 cursor-pointer ${
                    formState.showLogoKanan ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                  aria-pressed={formState.showLogoKanan}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                      formState.showLogoKanan ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle Logo Kiri */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/40 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                    <ShieldCheck size={16} className="text-amber-600 dark:text-amber-400" />
                    Logo Kiri (Logo Daerah / Pemda)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Menampilkan logo pemerintah daerah / provinsi di sebelah kiri kop surat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggle('showLogoKiri')}
                  className={`w-12 h-6 rounded-full p-1 transition-colors relative shrink-0 cursor-pointer ${
                    formState.showLogoKiri !== false ? 'bg-amber-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                  aria-pressed={formState.showLogoKiri !== false}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                      formState.showLogoKiri !== false ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Section 3: Informasi Terbit & Pejabat (Opsional Override) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <Calendar size={15} />
              <span>Informasi Terbit & Penandatangan (Opsional)</span>
            </div>

            <div className="bg-slate-50/80 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Calendar size={13} className="text-slate-400" />
                  Tanggal & Tempat Terbit
                </label>
                <input
                  type="text"
                  placeholder={defaultData?.tanggalTerbit || 'Purwakarta, 22 Desember 2025'}
                  value={formState.overrideTanggalTerbit || ''}
                  onChange={(e) => handleInputChange('overrideTanggalTerbit', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Clock size={13} className="text-slate-400" />
                  Durasi JP (Jam Pelajaran)
                </label>
                <input
                  type="text"
                  placeholder={defaultData?.durasiJp || '792'}
                  value={formState.overrideDurasiJp || ''}
                  onChange={(e) => handleInputChange('overrideDurasiJp', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <User size={13} className="text-slate-400" />
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  placeholder={defaultData?.kepalaSekolah || 'Nama Kepala Sekolah'}
                  value={formState.overrideKepalaSekolah || ''}
                  onChange={(e) => handleInputChange('overrideKepalaSekolah', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <FileCheck2 size={13} className="text-slate-400" />
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  placeholder={defaultData?.nipKepala || '19711102...'}
                  value={formState.overrideNipKepala || ''}
                  onChange={(e) => handleInputChange('overrideNipKepala', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Section: Preset TTD & Opsi Tambah TTD Manual (Mirip Ketarunaan, tersimpan di DB) */}
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                <PenTool size={14} />
                <span>Preset TTD & Penandatangan Manual (Piagam Depan)</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={(formState.customSigners?.length || 0) >= 4 && formState.sigPreset === 'CUSTOM'}
                onClick={() => {
                  setFormState((prev) => {
                    const currentList =
                      prev.sigPreset === 'CUSTOM' && prev.customSigners && prev.customSigners.length > 0
                        ? [...prev.customSigners]
                        : [
                            {
                              id: `sig-${Date.now()}-1`,
                              headerPrefix: '',
                              roleTitle: 'Kepala Sekolah,',
                              personName: prev.overrideKepalaSekolah || defaultData?.kepalaSekolah || '',
                              nip: prev.overrideNipKepala || defaultData?.nipKepala ? `NIP. ${prev.overrideNipKepala || defaultData?.nipKepala}` : '',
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
                    return {
                      ...prev,
                      sigPreset: 'CUSTOM',
                      customSigners: currentList,
                    };
                  });
                }}
                className="h-7 px-2.5 text-[11px] font-bold gap-1 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300"
              >
                <Plus size={13} />
                Tambah TTD Manual
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PKL_SIG_PRESETS.map((preset) => {
                const active = (formState.sigPreset || '1_PIHAK_KEPSEK') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setFormState((prev) => ({
                        ...prev,
                        sigPreset: preset.id,
                        ...(preset.id === 'CUSTOM' && (!prev.customSigners || prev.customSigners.length === 0)
                          ? {
                              customSigners: [
                                {
                                  id: `sig-${Date.now()}-1`,
                                  headerPrefix: '',
                                  roleTitle: 'Kepala Sekolah,',
                                  personName: prev.overrideKepalaSekolah || defaultData?.kepalaSekolah || '',
                                  nip: prev.overrideNipKepala || defaultData?.nipKepala ? `NIP. ${prev.overrideNipKepala || defaultData?.nipKepala}` : '',
                                  showTitimangsa: true,
                                },
                              ],
                            }
                          : {}),
                      }))
                    }
                    className={`text-left p-2.5 rounded-xl border-2 transition-all cursor-pointer ${
                      active
                        ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{preset.label}</div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {preset.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {formState.sigPreset === 'CUSTOM' && renderCustomSignerListEditor('customSigners')}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 flex items-center justify-between gap-3 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white flex items-center gap-1.5 cursor-pointer font-medium"
          >
            <RotateCcw size={14} />
            Reset Default
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="rounded-xl text-xs font-bold border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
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
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              Simpan Pengaturan
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
