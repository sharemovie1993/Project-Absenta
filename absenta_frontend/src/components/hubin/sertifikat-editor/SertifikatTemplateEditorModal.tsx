import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Save,
  Plus,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Grid,
  ZoomIn,
  ZoomOut,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Italic,
  Underline,
  Upload,
  Download,
  FileJson,
  ArrowUp,
  ArrowDown,
  AlignHorizontalJustifyCenter,
  Loader2,
  LayoutTemplate,
  Sparkles,
  Image as ImageIcon,
  Layers,
  Sliders,
  RotateCcw,
  Building2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../ui/Button';
import { hubinApi } from '../../../api/hubin.api';
import {
  A4_LANDSCAPE_H_MM,
  A4_LANDSCAPE_W_MM,
  ELEMENT_PALETTE,
  SERTIFIKAT_VARIABLES,
  type SertifikatCustomLayout,
  type SertifikatElementType,
  type SertifikatFrameStyle,
  type SertifikatLayoutElement,
  type SertifikatPageSide,
  type SertifikatKopLine,
  buildDefaultKopLinesFromTenant,
  createDefaultCustomLayout,
  createSampleCertData,
} from './sertifikatLayoutSchema';
import { SertifikatCustomSheet } from './SertifikatCustomSheet';
import {
  type SertifikatPklPrintSettings,
  saveStoredSertifikatSettings,
} from '../PengaturanCetakSertifikatModal';
import type { SertifikatPklPrintData } from '../../../utils/print/modules/pdfSertifikatPkl';
import type { ModernSheetTenantInfo } from '../SertifikatPklModernSheets';

export interface SertifikatTemplateEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSettings: SertifikatPklPrintSettings;
  onSaved: (updatedSettings: SertifikatPklPrintSettings) => void;
  previewCertData?: SertifikatPklPrintData | null;
  tenantInfo?: ModernSheetTenantInfo;
  periodeMulai?: string | Date | null;
  periodeSelesai?: string | Date | null;
}

const compressImageFile = (file: File, maxWidth = 1600): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar blangko'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal mengunggah file gambar'));
    reader.readAsDataURL(file);
  });
};

// 1mm at 96dpi ≈ 3.7795px
const MM_TO_PX = 3.7795275591;

export const SertifikatTemplateEditorModal: React.FC<SertifikatTemplateEditorModalProps> = ({
  isOpen,
  onClose,
  currentSettings,
  onSaved,
  previewCertData,
  tenantInfo,
  periodeMulai,
  periodeSelesai,
}) => {
  const [layout, setLayout] = useState<SertifikatCustomLayout>(() =>
    currentSettings.customLayout
      ? JSON.parse(JSON.stringify(currentSettings.customLayout))
      : createDefaultCustomLayout('classic')
  );
  const [activeSide, setActiveSide] = useState<SertifikatPageSide>('front');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<'elements' | 'layers' | 'page'>('elements');
  const [showGrid, setShowGrid] = useState(true);
  const [snapMm, setSnapMm] = useState(2);
  const [zoom, setZoom] = useState(0.74);
  const [isSaving, setIsSaving] = useState(false);

  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const jsonImportInputRef = useRef<HTMLInputElement>(null);
  const bgUploadInputRef = useRef<HTMLInputElement>(null);

  // Sync layout when modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (currentSettings.customLayout) {
      setLayout(JSON.parse(JSON.stringify(currentSettings.customLayout)));
    } else {
      const initialPreset =
        currentSettings.templateVariant === 'MODERN_NAVY_GOLD'
          ? 'modern'
          : currentSettings.templateVariant === 'CUSTOM_BLANKO'
            ? 'blanko'
            : 'classic';
      const base = createDefaultCustomLayout(initialPreset);
      if (currentSettings.customFrontBg) base.front.backgroundImage = currentSettings.customFrontBg;
      if (currentSettings.customBackBg) base.back.backgroundImage = currentSettings.customBackBg;
      setLayout(base);
    }
    setSelectedId(null);
  }, [isOpen, currentSettings]);

  // Auto-fit zoom to viewport width on open
  useEffect(() => {
    if (!isOpen) return;
    const fit = () => {
      const vp = canvasViewportRef.current;
      if (!vp) return;
      const availW = vp.clientWidth - 48;
      const availH = vp.clientHeight - 48;
      const sheetPxW = A4_LANDSCAPE_W_MM * MM_TO_PX;
      const sheetPxH = A4_LANDSCAPE_H_MM * MM_TO_PX;
      const scale = Math.min(availW / sheetPxW, availH / sheetPxH, 1);
      setZoom(Math.max(0.45, Math.min(1.1, Math.round(scale * 100) / 100)));
    };
    const timer = setTimeout(fit, 40);
    window.addEventListener('resize', fit);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', fit);
    };
  }, [isOpen]);

  const currentPage = layout[activeSide];
  const selectedEl = currentPage.elements.find((e) => e.id === selectedId) || null;

  const updateCurrentPage = useCallback(
    (updater: (prev: SertifikatCustomLayout['front']) => SertifikatCustomLayout['front']) => {
      setLayout((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        [activeSide]: updater(prev[activeSide]),
      }));
    },
    [activeSide]
  );

  const handleUpdateElement = useCallback(
    (id: string, patch: Partial<SertifikatLayoutElement>) => {
      updateCurrentPage((pg) => ({
        ...pg,
        elements: pg.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
      }));
    },
    [updateCurrentPage]
  );

  const handleDeleteElement = useCallback(
    (id: string) => {
      updateCurrentPage((pg) => ({
        ...pg,
        elements: pg.elements.filter((el) => el.id !== id),
      }));
      if (selectedId === id) setSelectedId(null);
    },
    [updateCurrentPage, selectedId]
  );

  // Keyboard shortcuts (arrow nudge & delete) when not typing in an input/textarea
  useEffect(() => {
    if (!isOpen || !selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const el = currentPage.elements.find((x) => x.id === selectedId);
      if (!el || el.locked) return;

      const step = e.shiftKey ? 5 : 1;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleUpdateElement(el.id, { x: Math.max(0, el.x - step) });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleUpdateElement(el.id, { x: Math.min(A4_LANDSCAPE_W_MM - el.w, el.x + step) });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleUpdateElement(el.id, { y: Math.max(0, el.y - step) });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleUpdateElement(el.id, { y: Math.min(A4_LANDSCAPE_H_MM - el.h, el.y + step) });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteElement(el.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selectedId, currentPage.elements, handleUpdateElement, handleDeleteElement]);

  if (!isOpen) return null;

  const certDataForPreview = previewCertData || createSampleCertData();
  const tenantForPreview: ModernSheetTenantInfo = tenantInfo || {
    name: certDataForPreview.sekolah.nama,
    address: certDataForPreview.sekolah.alamat,
    phone: certDataForPreview.sekolah.telepon,
    email: certDataForPreview.sekolah.email,
    website: certDataForPreview.sekolah.website,
    logo_url: certDataForPreview.sekolah.logo_url,
    logo_daerah_url: certDataForPreview.sekolah.logo_daerah,
    nama_dinas_atas: 'PEMERINTAH DAERAH PROVINSI JAWA BARAT',
    nama_dinas_bawah: 'DINAS PENDIDIKAN',
  };

  const handleAddElement = (type: SertifikatElementType) => {
    const def = ELEMENT_PALETTE.find((p) => p.type === type);
    const maxZ = currentPage.elements.reduce((m, e) => Math.max(m, e.zIndex ?? 0), 0);
    const newId = `el-${type}-${Date.now().toString(36)}`;
    const w = def?.defaultW ?? 120;
    const h = def?.defaultH ?? 16;

    const newEl: SertifikatLayoutElement = {
      id: newId,
      type,
      label: def?.label || type,
      x: Math.round((A4_LANDSCAPE_W_MM - w) / 2),
      y: Math.round((A4_LANDSCAPE_H_MM - h) / 2),
      w,
      h,
      zIndex: maxZ + 1,
      visible: true,
      ...(type === 'text'
        ? {
            content: 'Teks Baru — {{nama_siswa}}',
            fontSize: 11,
            fontWeight: 'normal',
            fontFamily: 'sans',
            textAlign: 'center',
            color: '#0f172a',
            lineHeight: 1.4,
          }
        : {}),
      ...(type === 'divider'
        ? {
            borderColor: currentSettings.accentPrimary || '#16325C',
            borderWidth: 2,
          }
        : {}),
      ...(type === 'box'
        ? {
            backgroundColor: 'rgba(22,50,92,0.04)',
            borderColor: currentSettings.accentPrimary || '#16325C',
            borderWidth: 1.5,
            borderRadius: 6,
          }
        : {}),
      ...(type === 'biodata_table' || type === 'nilai_table' || type === 'signature_kepsek' || type === 'signature_dudi'
        ? {
            fontSize: 10,
            fontFamily: 'sans',
            color: '#0f172a',
          }
        : {}),
    };

    updateCurrentPage((pg) => ({ ...pg, elements: [...pg.elements, newEl] }));
    setSelectedId(newId);
    toast.success(`Elemen "${newEl.label}" ditambahkan`);
  };

  const handleDuplicateElement = (el: SertifikatLayoutElement) => {
    const maxZ = currentPage.elements.reduce((m, x) => Math.max(m, x.zIndex ?? 0), 0);
    const copy: SertifikatLayoutElement = {
      ...JSON.parse(JSON.stringify(el)),
      id: `el-${el.type}-${Date.now().toString(36)}`,
      label: `${el.label} (Salinan)`,
      x: Math.min(A4_LANDSCAPE_W_MM - el.w, el.x + 6),
      y: Math.min(A4_LANDSCAPE_H_MM - el.h, el.y + 6),
      zIndex: maxZ + 1,
      locked: false,
    };
    updateCurrentPage((pg) => ({ ...pg, elements: [...pg.elements, copy] }));
    setSelectedId(copy.id);
  };

  const handleMoveZ = (el: SertifikatLayoutElement, dir: 1 | -1) => {
    handleUpdateElement(el.id, { zIndex: Math.max(0, (el.zIndex ?? 1) + dir) });
  };

  const handleUploadPageBg = async (file?: File | null) => {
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
      const compressed = await compressImageFile(file, 1600);
      updateCurrentPage((pg) => ({ ...pg, backgroundImage: compressed }));
      toast.success(
        activeSide === 'front'
          ? 'Background Halaman Depan berhasil dimuat'
          : 'Background Halaman Belakang berhasil dimuat'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Gagal memuat gambar');
    }
  };

  const handleLoadPreset = (preset: 'classic' | 'modern' | 'blanko') => {
    const next = createDefaultCustomLayout(preset);
    // Pertahankan gambar background jika user sudah mengunggahnya
    if (layout.front.backgroundImage) next.front.backgroundImage = layout.front.backgroundImage;
    if (layout.back.backgroundImage) next.back.backgroundImage = layout.back.backgroundImage;
    setLayout(next);
    setSelectedId(null);
    toast.info(`Preset "${next.name}" dimuat ke kanvas`);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-sertifikat-pkl-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('File JSON template berhasil diunduh');
  };

  const handleImportJson = (file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed?.front?.elements || !parsed?.back?.elements) {
          throw new Error('Struktur JSON template tidak valid');
        }
        setLayout(parsed);
        setSelectedId(null);
        toast.success('Template JSON berhasil diimpor!');
      } catch (err: any) {
        toast.error(err?.message || 'File JSON tidak valid');
      }
    };
    reader.readAsText(file);
  };

  const handleSaveToDatabase = async () => {
    setIsSaving(true);
    try {
      const nextSettings: SertifikatPklPrintSettings = {
        ...currentSettings,
        templateVariant: 'CUSTOM_LAYOUT',
        customLayout: {
          ...layout,
          updatedAt: new Date().toISOString(),
        },
      };
      saveStoredSertifikatSettings(nextSettings);
      try {
        await hubinApi.updateSettings({ sertifikatTemplateConfig: nextSettings });
        toast.success('Template kustom tersimpan ke database sekolah!');
      } catch {
        toast.warning('Tersimpan lokal (akun Anda tidak memiliki izin ubah pengaturan global sekolah).');
      }
      onSaved(nextSettings);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const sheetScaledW = A4_LANDSCAPE_W_MM * MM_TO_PX * zoom;
  const sheetScaledH = A4_LANDSCAPE_H_MM * MM_TO_PX * zoom;

  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-3">
      <div className="w-[98vw] h-[96vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden">
        {/* ══ TOP STUDIO BAR ══ */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Visual Editor Template Sertifikat PKL
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                  A4 Landscape (297×210 mm)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Geser, ubah ukuran, & kustomisasi tata letak bebas — tersimpan sebagai JSON di database sekolah
              </p>
            </div>
          </div>

          {/* Center Page Switcher */}
          <div className="flex items-center bg-slate-200/80 dark:bg-slate-800 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setActiveSide('front');
                setSelectedId(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                activeSide === 'front'
                  ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Halaman Depan (Piagam)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSide('back');
                setSelectedId(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                activeSide === 'back'
                  ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Halaman Belakang (Transkrip)
            </button>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Muat Preset"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  handleLoadPreset(e.target.value as 'classic' | 'modern' | 'blanko');
                  e.target.value = '';
                }
              }}
              className="h-8 px-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
            >
              <option value="" disabled>
                Muat Preset...
              </option>
              <option value="classic">Preset Klasik Formal</option>
              <option value="modern">Preset Modern Navy-Gold</option>
              <option value="blanko">Preset Blangko Kosong</option>
            </select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportJson}
              className="h-8 px-2.5 text-xs gap-1"
              title="Ekspor konfigurasi JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Ekspor JSON</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => jsonImportInputRef.current?.click()}
              className="h-8 px-2.5 text-xs gap-1"
              title="Impor konfigurasi JSON"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Impor JSON</span>
            </Button>
            <input
              ref={jsonImportInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                handleImportJson(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <Button
              type="button"
              size="sm"
              onClick={handleSaveToDatabase}
              disabled={isSaving}
              className="h-8 px-3.5 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan ke Database</span>
            </Button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              title="Tutup Editor"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ══ WORKSPACE 3-COLUMN LAYOUT ══ */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* ── LEFT PANEL: Elements / Layers / Page Background ── */}
          <div className="w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0">
            <div className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold">
              {[
                { id: 'elements', label: 'Elemen', icon: Plus },
                { id: 'layers', label: 'Layer', icon: Layers },
                { id: 'page', label: 'Halaman', icon: ImageIcon },
              ].map((t) => {
                const Icon = t.icon;
                const active = leftTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLeftTab(t.id as any)}
                    className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                      active
                        ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {leftTab === 'elements' && (
                <>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klik untuk menambah elemen baru ke kanvas{' '}
                    <strong>{activeSide === 'front' ? 'Halaman Depan' : 'Halaman Belakang'}</strong>:
                  </p>
                  <div className="space-y-1.5">
                    {ELEMENT_PALETTE.map((item) => (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => handleAddElement(item.type)}
                        className="w-full text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition-all group"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                            {item.label}
                          </span>
                          <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600" />
                        </div>
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {leftTab === 'layers' && (
                <div className="space-y-1.5">
                  {[...currentPage.elements]
                    .sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0))
                    .map((el) => {
                      const isSel = el.id === selectedId;
                      return (
                        <div
                          key={el.id}
                          onClick={() => setSelectedId(el.id)}
                          className={`p-2 rounded-lg border flex items-center justify-between gap-1.5 cursor-pointer transition-all ${
                            isSel
                              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span
                            className={`text-xs font-medium truncate ${
                              el.visible === false ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {el.label}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateElement(el.id, { visible: el.visible === false ? true : false });
                              }}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                              title={el.visible === false ? 'Tampilkan' : 'Sembunyikan'}
                            >
                              {el.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateElement(el.id, { locked: !el.locked });
                              }}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                              title={el.locked ? 'Buka Kunci' : 'Kunci Posisi'}
                            >
                              {el.locked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteElement(el.id);
                              }}
                              className="p-1 rounded hover:bg-rose-100 text-rose-500"
                              title="Hapus"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {leftTab === 'page' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Template
                    </label>
                    <input
                      type="text"
                      value={layout.name}
                      onChange={(e) => setLayout((prev) => ({ ...prev, name: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Gaya Bingkai ({activeSide === 'front' ? 'Depan' : 'Belakang'})
                    </label>
                    <select
                      value={currentPage.frameStyle}
                      onChange={(e) =>
                        updateCurrentPage((pg) => ({ ...pg, frameStyle: e.target.value as SertifikatFrameStyle }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="none">Tanpa Bingkai (Cocok untuk Blangko)</option>
                      <option value="classic_double">Klasik Garis Ganda</option>
                      <option value="modern_navy_gold">Modern Navy-Gold Ornamen</option>
                      <option value="minimal_line">Garis Minimalis</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Warna Latar Kertas
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={currentPage.backgroundColor || '#ffffff'}
                        onChange={(e) => updateCurrentPage((pg) => ({ ...pg, backgroundColor: e.target.value }))}
                        className="w-8 h-8 rounded cursor-pointer border border-slate-300"
                      />
                      <input
                        type="text"
                        value={currentPage.backgroundColor || '#ffffff'}
                        onChange={(e) => updateCurrentPage((pg) => ({ ...pg, backgroundColor: e.target.value }))}
                        className="flex-1 px-2 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Gambar Background / Blangko (A4 Landscape)
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => bgUploadInputRef.current?.click()}
                      className="w-full text-xs gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Unggah Gambar PNG/JPG
                    </Button>
                    <input
                      ref={bgUploadInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadPageBg(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    {currentPage.backgroundImage && (
                      <div className="mt-2 space-y-1.5">
                        <img
                          src={currentPage.backgroundImage}
                          alt="Preview BG"
                          className="w-full h-24 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => updateCurrentPage((pg) => ({ ...pg, backgroundImage: undefined }))}
                          className="w-full text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" /> Hapus Background
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── CENTER CANVAS AREA ── */}
          <div className="flex-1 flex flex-col bg-slate-200/80 dark:bg-slate-950 min-w-0 overflow-hidden">
            {/* Mini Canvas Controls */}
            <div className="px-4 py-1.5 border-b border-slate-300/70 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/70 flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md font-medium ${
                    showGrid
                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  Grid 10mm
                </button>
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <span>Snap:</span>
                  <select
                    value={snapMm}
                    onChange={(e) => setSnapMm(Number(e.target.value))}
                    className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  >
                    <option value={0}>Bebas</option>
                    <option value={1}>1 mm</option>
                    <option value={2}>2 mm</option>
                    <option value={5}>5 mm</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.1) * 100) / 100))}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
                  title="Perkecil"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="w-11 text-center font-mono text-[11px] font-semibold">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.25, Math.round((z + 0.1) * 100) / 100))}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
                  title="Perbesar"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Scrollable Canvas Viewport */}
            <div
              ref={canvasViewportRef}
              className="flex-1 overflow-auto flex items-center justify-center p-6"
              onClick={() => setSelectedId(null)}
            >
              <div
                style={{
                  width: `${sheetScaledW}px`,
                  height: `${sheetScaledH}px`,
                  flexShrink: 0,
                }}
                className="shadow-2xl ring-1 ring-slate-400/50 bg-white relative"
              >
                <SertifikatCustomSheet
                  page={currentPage}
                  certData={certDataForPreview}
                  tenantInfo={tenantForPreview}
                  settings={currentSettings}
                  periodeMulai={periodeMulai || '2026-06-29'}
                  periodeSelesai={periodeSelesai || '2026-10-16'}
                  editable={true}
                  selectedId={selectedId}
                  showGrid={showGrid}
                  snapMm={snapMm}
                  zoomScale={zoom}
                  onSelectElement={setSelectedId}
                  onUpdateElement={handleUpdateElement}
                />
              </div>
            </div>
          </div>

          {/* ── RIGHT PANEL: Property Inspector ── */}
          <div className="w-72 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0">
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
              <span>Properti Elemen</span>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">
              {!selectedEl ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 px-3">
                  <Sparkles className="w-8 h-8 mb-2 opacity-50" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Pilih elemen di kanvas
                  </p>
                  <p className="text-[11px] mt-1 leading-relaxed">
                    Klik blok teks, kop, tabel, atau tanda tangan untuk menggeser, mengubah ukuran, font, warna, atau menyisipkan variabel dinamis.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Label & Quick Actions */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Nama Layer
                    </label>
                    <input
                      type="text"
                      value={selectedEl.label}
                      onChange={(e) => handleUpdateElement(selectedEl.id, { label: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>

                  {/* Position & Size (mm) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10.5px] font-bold text-slate-500 uppercase">
                        Posisi & Ukuran (mm)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateElement(selectedEl.id, {
                            x: Math.round(((A4_LANDSCAPE_W_MM - selectedEl.w) / 2) * 10) / 10,
                          })
                        }
                        className="text-[10px] font-semibold text-indigo-600 hover:underline flex items-center gap-0.5"
                        title="Posisikan tepat di tengah horizontal kertas"
                      >
                        <AlignHorizontalJustifyCenter className="w-3 h-3" />
                        Tengah
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['x', 'X (Kiri)'],
                          ['y', 'Y (Atas)'],
                          ['w', 'Lebar'],
                          ['h', 'Tinggi'],
                        ] as const
                      ).map(([field, label]) => (
                        <div key={field}>
                          <label className="block text-[10px] text-slate-500 mb-0.5">{label}</label>
                          <input
                            type="number"
                            step={1}
                            value={Math.round(selectedEl[field] * 10) / 10}
                            onChange={(e) =>
                              handleUpdateElement(selectedEl.id, { [field]: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Text Content & Dynamic Variables */}
                  {selectedEl.type === 'text' && (
                    <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                          Isi Teks (Mendukung Variabel)
                        </label>
                        <textarea
                          rows={4}
                          value={selectedEl.content || ''}
                          onChange={(e) => handleUpdateElement(selectedEl.id, { content: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 leading-relaxed"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                          Sisipkan Variabel Dinamis (Klik)
                        </label>
                        <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                          {SERTIFIKAT_VARIABLES.map((v) => (
                            <button
                              key={v.token}
                              type="button"
                              onClick={() =>
                                handleUpdateElement(selectedEl.id, {
                                  content: `${selectedEl.content || ''}${selectedEl.content ? ' ' : ''}${v.token}`,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-[10px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50"
                              title={v.token}
                            >
                              + {v.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Typography Controls */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Font</label>
                          <select
                            value={selectedEl.fontFamily || 'sans'}
                            onChange={(e) =>
                              handleUpdateElement(selectedEl.id, { fontFamily: e.target.value as any })
                            }
                            className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                          >
                            <option value="sans">Sans-Serif (Arial)</option>
                            <option value="serif">Serif (Times)</option>
                            <option value="mono">Monospace</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Ukuran (pt)</label>
                          <input
                            type="number"
                            min={6}
                            max={48}
                            step={0.5}
                            value={selectedEl.fontSize ?? 10}
                            onChange={(e) =>
                              handleUpdateElement(selectedEl.id, { fontSize: Number(e.target.value) || 10 })
                            }
                            className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                          />
                        </div>
                      </div>

                      {/* Style Buttons */}
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateElement(selectedEl.id, {
                                fontWeight: selectedEl.fontWeight === 'bold' ? 'normal' : 'bold',
                              })
                            }
                            className={`p-1.5 rounded border ${
                              selectedEl.fontWeight === 'bold'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'border-slate-300 dark:border-slate-700'
                            }`}
                            title="Tebal"
                          >
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateElement(selectedEl.id, {
                                fontStyle: selectedEl.fontStyle === 'italic' ? 'normal' : 'italic',
                              })
                            }
                            className={`p-1.5 rounded border ${
                              selectedEl.fontStyle === 'italic'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'border-slate-300 dark:border-slate-700'
                            }`}
                            title="Miring"
                          >
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateElement(selectedEl.id, { underline: !selectedEl.underline })
                            }
                            className={`p-1.5 rounded border ${
                              selectedEl.underline
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'border-slate-300 dark:border-slate-700'
                            }`}
                            title="Garis Bawah"
                          >
                            <Underline className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateElement(selectedEl.id, {
                                textTransform: selectedEl.textTransform === 'uppercase' ? 'none' : 'uppercase',
                              })
                            }
                            className={`px-1.5 py-1 text-[10px] font-bold rounded border ${
                              selectedEl.textTransform === 'uppercase'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'border-slate-300 dark:border-slate-700'
                            }`}
                            title="Huruf Kapital"
                          >
                            AA
                          </button>
                        </div>

                        <div className="flex items-center gap-0.5">
                          {(
                            [
                              ['left', AlignLeft],
                              ['center', AlignCenter],
                              ['right', AlignRight],
                              ['justify', AlignJustify],
                            ] as const
                          ).map(([align, Icon]) => (
                            <button
                              key={align}
                              type="button"
                              onClick={() => handleUpdateElement(selectedEl.id, { textAlign: align })}
                              className={`p-1.5 rounded border ${
                                (selectedEl.textAlign || 'left') === align
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Color & Line Height */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Warna Teks</label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={selectedEl.color || '#0f172a'}
                              onChange={(e) => handleUpdateElement(selectedEl.id, { color: e.target.value })}
                              className="w-7 h-7 rounded cursor-pointer border border-slate-300"
                            />
                            <input
                              type="text"
                              value={selectedEl.color || '#0f172a'}
                              onChange={(e) => handleUpdateElement(selectedEl.id, { color: e.target.value })}
                              className="w-full px-1.5 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Spasi Baris</label>
                          <input
                            type="number"
                            min={1}
                            max={2.5}
                            step={0.1}
                            value={selectedEl.lineHeight ?? 1.35}
                            onChange={(e) =>
                              handleUpdateElement(selectedEl.id, { lineHeight: Number(e.target.value) || 1.35 })
                            }
                            className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Hybrid Kop Surat Controls */}
                  {selectedEl.type === 'kop_surat' && (() => {
                    const activeKopMode = selectedEl.kopMode || 'school_header';
                    const activeKopLines: SertifikatKopLine[] =
                      selectedEl.kopLines && selectedEl.kopLines.length > 0
                        ? selectedEl.kopLines
                        : buildDefaultKopLinesFromTenant(tenantForPreview, certDataForPreview);

                    const updateKopLines = (updater: (lines: SertifikatKopLine[]) => SertifikatKopLine[]) => {
                      handleUpdateElement(selectedEl.id, {
                        kopMode: 'custom_lines',
                        kopLines: updater(activeKopLines),
                      });
                    };

                    const moveKopLine = (idx: number, dir: -1 | 1) => {
                      const targetIdx = idx + dir;
                      if (targetIdx < 0 || targetIdx >= activeKopLines.length) return;
                      updateKopLines((prev) => {
                        const copy = [...prev];
                        const [moved] = copy.splice(idx, 1);
                        copy.splice(targetIdx, 0, moved);
                        return copy;
                      });
                    };

                    return (
                      <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3">
                        {/* Mode Toggle */}
                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1.5">
                            Sumber Kop Surat (Hybrid)
                          </label>
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateElement(selectedEl.id, { kopMode: 'school_header' })
                              }
                              className={`px-2 py-1.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                                activeKopMode === 'school_header'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
                              }`}
                            >
                              Kop Sekolah Resmi
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateElement(selectedEl.id, {
                                  kopMode: 'custom_lines',
                                  kopLines:
                                    selectedEl.kopLines && selectedEl.kopLines.length > 0
                                      ? selectedEl.kopLines
                                      : buildDefaultKopLinesFromTenant(
                                          tenantForPreview,
                                          certDataForPreview
                                        ),
                                })
                              }
                              className={`px-2 py-1.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                                activeKopMode === 'custom_lines'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
                              }`}
                            >
                              Kustom Per Baris
                            </button>
                          </div>
                        </div>

                        {/* Toggles Umum (Logo & Garis Pemisah) + Font */}
                        <div className="space-y-1.5 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                          <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-200">
                              <input
                                type="checkbox"
                                checked={selectedEl.kopShowLogoLeft ?? (currentSettings.showLogoKiri !== false)}
                                onChange={(e) =>
                                  handleUpdateElement(selectedEl.id, { kopShowLogoLeft: e.target.checked })
                                }
                                className="rounded border-slate-300 text-indigo-600"
                              />
                              <span>Logo Kiri</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-200">
                              <input
                                type="checkbox"
                                checked={selectedEl.kopShowLogoRight ?? (currentSettings.showLogoKanan !== false)}
                                onChange={(e) =>
                                  handleUpdateElement(selectedEl.id, { kopShowLogoRight: e.target.checked })
                                }
                                className="rounded border-slate-300 text-indigo-600"
                              />
                              <span>Logo Kanan</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-200 col-span-2">
                              <input
                                type="checkbox"
                                checked={selectedEl.kopShowDivider ?? true}
                                onChange={(e) =>
                                  handleUpdateElement(selectedEl.id, { kopShowDivider: e.target.checked })
                                }
                                className="rounded border-slate-300 text-indigo-600"
                              />
                              <span>Tampilkan Garis Bawah Kop</span>
                            </label>
                          </div>

                          <div className="pt-1">
                            <label className="block text-[10px] text-slate-500 mb-0.5">Keluarga Font Kop</label>
                            <select
                              value={selectedEl.fontFamily || 'sans'}
                              onChange={(e) =>
                                handleUpdateElement(selectedEl.id, { fontFamily: e.target.value as any })
                              }
                              className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                            >
                              <option value="sans">Sans-Serif (Arial)</option>
                              <option value="serif">Serif (Times New Roman)</option>
                              <option value="mono">Monospace</option>
                            </select>
                          </div>
                        </div>

                        {activeKopMode === 'school_header' ? (
                          <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 text-[10.5px] text-indigo-800 dark:text-indigo-200 leading-relaxed space-y-1">
                            <div className="font-bold flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Sinkron Otomatis Komponen PrintHeader</span>
                            </div>
                            <p className="text-[10px] opacity-90">
                              Isi dan gaya baris kop mengikuti Pengaturan Kop Sekolah resmi (termasuk baris kustom sekolah). Pilih{' '}
                              <strong>Kustom Per Baris</strong> di atas jika ingin mengedit tiap baris khusus sertifikat ini.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold uppercase text-slate-500">
                                Daftar Baris Kop ({activeKopLines.length})
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleUpdateElement(selectedEl.id, {
                                      kopLines: buildDefaultKopLinesFromTenant(
                                        tenantForPreview,
                                        certDataForPreview
                                      ),
                                    });
                                    toast.success('Baris kop dimuat ulang dari profil sekolah');
                                  }}
                                  className="px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                                  title="Muat ulang baris default dari Kop Sekolah"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>Muat Kop</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateKopLines((prev) => [
                                      ...prev,
                                      {
                                        id: `kop-${Date.now().toString(36)}`,
                                        text: 'Baris Kop Baru',
                                        fontSize: 9,
                                        bold: false,
                                        italic: false,
                                        underline: false,
                                        uppercase: false,
                                        color: '#0f172a',
                                      },
                                    ])
                                  }
                                  className="px-1.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                  <span>Baris</span>
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                              {activeKopLines.map((line, idx) => (
                                <div
                                  key={line.id}
                                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                      Baris #{idx + 1}
                                    </span>
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => moveKopLine(idx, -1)}
                                        className="p-0.5 rounded text-slate-500 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                                        title="Geser ke atas"
                                      >
                                        <ArrowUp className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === activeKopLines.length - 1}
                                        onClick={() => moveKopLine(idx, 1)}
                                        className="p-0.5 rounded text-slate-500 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                                        title="Geser ke bawah"
                                      >
                                        <ArrowDown className="w-3 h-3" />
                                      </button>
                                      {activeKopLines.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateKopLines((prev) =>
                                              prev.filter((l) => l.id !== line.id)
                                            )
                                          }
                                          className="p-0.5 rounded text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/40 cursor-pointer"
                                          title="Hapus baris"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <input
                                    type="text"
                                    value={line.text}
                                    placeholder="Teks atau {{nama_sekolah}}"
                                    onChange={(e) =>
                                      updateKopLines((prev) =>
                                        prev.map((l) =>
                                          l.id === line.id ? { ...l, text: e.target.value } : l
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />

                                  <div className="flex items-center justify-between gap-1">
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateKopLines((prev) =>
                                            prev.map((l) =>
                                              l.id === line.id ? { ...l, bold: !l.bold } : l
                                            )
                                          )
                                        }
                                        className={`p-1 rounded border text-[10px] cursor-pointer ${
                                          line.bold
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'border-slate-300 dark:border-slate-700'
                                        }`}
                                        title="Tebal"
                                      >
                                        <Bold className="w-2.5 h-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateKopLines((prev) =>
                                            prev.map((l) =>
                                              l.id === line.id ? { ...l, italic: !l.italic } : l
                                            )
                                          )
                                        }
                                        className={`p-1 rounded border text-[10px] cursor-pointer ${
                                          line.italic
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'border-slate-300 dark:border-slate-700'
                                        }`}
                                        title="Miring"
                                      >
                                        <Italic className="w-2.5 h-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateKopLines((prev) =>
                                            prev.map((l) =>
                                              l.id === line.id ? { ...l, underline: !l.underline } : l
                                            )
                                          )
                                        }
                                        className={`p-1 rounded border text-[10px] cursor-pointer ${
                                          line.underline
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'border-slate-300 dark:border-slate-700'
                                        }`}
                                        title="Garis bawah"
                                      >
                                        <Underline className="w-2.5 h-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateKopLines((prev) =>
                                            prev.map((l) =>
                                              l.id === line.id ? { ...l, uppercase: !l.uppercase } : l
                                            )
                                          )
                                        }
                                        className={`px-1 py-0.5 rounded border text-[9px] font-bold cursor-pointer ${
                                          line.uppercase
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'border-slate-300 dark:border-slate-700'
                                        }`}
                                        title="Huruf kapital"
                                      >
                                        AA
                                      </button>
                                    </div>

                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={6}
                                        max={24}
                                        step={0.5}
                                        value={line.fontSize ?? 10}
                                        onChange={(e) =>
                                          updateKopLines((prev) =>
                                            prev.map((l) =>
                                              l.id === line.id
                                                ? { ...l, fontSize: Number(e.target.value) || 10 }
                                                : l
                                            )
                                          )
                                        }
                                        className="w-12 px-1 py-0.5 text-[10.5px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                        title="Ukuran font (pt)"
                                      />
                                      <input
                                        type="color"
                                        value={line.color || '#0f172a'}
                                        onChange={(e) =>
                                          updateKopLines((prev) =>
                                            prev.map((l) =>
                                              l.id === line.id ? { ...l, color: e.target.value } : l
                                            )
                                          )
                                        }
                                        className="w-5 h-5 rounded cursor-pointer border border-slate-300"
                                        title="Warna teks baris"
                                      />
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Font size for Table / Signature blocks */}
                  {(selectedEl.type === 'biodata_table' ||
                    selectedEl.type === 'nilai_table' ||
                    selectedEl.type === 'signature_kepsek' ||
                    selectedEl.type === 'signature_dudi') && (
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Ukuran Font (pt)</label>
                        <input
                          type="number"
                          min={7}
                          max={16}
                          step={0.5}
                          value={selectedEl.fontSize ?? 10}
                          onChange={(e) =>
                            handleUpdateElement(selectedEl.id, { fontSize: Number(e.target.value) || 10 })
                          }
                          className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Warna Teks</label>
                        <input
                          type="color"
                          value={selectedEl.color || '#0f172a'}
                          onChange={(e) => handleUpdateElement(selectedEl.id, { color: e.target.value })}
                          className="w-full h-7 rounded cursor-pointer border border-slate-300"
                        />
                      </div>
                    </div>
                  )}

                  {/* Box / Divider Style */}
                  {(selectedEl.type === 'box' || selectedEl.type === 'divider') && (
                    <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Warna Garis</label>
                          <input
                            type="color"
                            value={selectedEl.borderColor || '#16325C'}
                            onChange={(e) => handleUpdateElement(selectedEl.id, { borderColor: e.target.value })}
                            className="w-full h-7 rounded cursor-pointer border border-slate-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Tebal (px)</label>
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={selectedEl.borderWidth ?? 2}
                            onChange={(e) =>
                              handleUpdateElement(selectedEl.id, { borderWidth: Number(e.target.value) || 1 })
                            }
                            className="w-full px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                          />
                        </div>
                      </div>
                      {selectedEl.type === 'box' && (
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Warna Latar</label>
                          <input
                            type="color"
                            value={selectedEl.backgroundColor?.startsWith('#') ? selectedEl.backgroundColor : '#f8fafc'}
                            onChange={(e) =>
                              handleUpdateElement(selectedEl.id, { backgroundColor: e.target.value })
                            }
                            className="w-full h-7 rounded cursor-pointer border border-slate-300"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Layer Ordering & Actions */}
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleMoveZ(selectedEl, 1)}
                        className="text-xs h-7 gap-1"
                      >
                        <ArrowUp className="w-3 h-3" /> Maju
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleMoveZ(selectedEl, -1)}
                        className="text-xs h-7 gap-1"
                      >
                        <ArrowDown className="w-3 h-3" /> Mundur
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleDuplicateElement(selectedEl)}
                        className="text-xs h-7 gap-1"
                      >
                        <Copy className="w-3 h-3" /> Duplikat
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteElement(selectedEl.id)}
                        className="text-xs h-7 gap-1 text-rose-600 border-rose-200 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3 h-3" /> Hapus
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
