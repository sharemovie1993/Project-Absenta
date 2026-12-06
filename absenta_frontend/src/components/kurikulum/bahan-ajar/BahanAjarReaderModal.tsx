import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Sparkles,
  Clock,
  CheckCircle2,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  FileText,
  Users,
  Compass,
  ArrowRight,
  Sliders,
  Tv,
  Presentation,
  Check,
  ChevronUp,
  ChevronDown,
  Layers,
  ExternalLink,
  Download
} from 'lucide-react';
import { Modal, Button } from '../../ui';
import {
  getReaderContent,
  getMateriSlides,
  MateriSlideItem,
  PertemuanItem,
  AvailableModulItem,
  AttachedFileItem
} from '../../../api/bahan-ajar.api';
import { toast } from 'react-hot-toast';
import { cn, resolveProfilePhotoUrl } from '../../../lib/utils';

interface BahanAjarReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  perangkatId?: string;
  mapelId?: string;
  mapelNama?: string;
  kelasNama?: string;
  tingkat?: number;
  fase?: string;
  onOpenJurnal?: (data: { judul_materi: string; deskripsi: string }) => void;
  isolatedMode?: boolean;
  zIndex?: number;
}

export type ProjectorTab = 'ALL' | 'PEMANTIK' | 'MATERI' | 'LKPD' | 'REFLEKSI';

function getFileFormatMeta(fileUrl?: string): { ext: string; badgeClass: string } {
  const clean = String(fileUrl || '').split('?')[0].toLowerCase();
  const match = clean.match(/\.([a-z0-9]+)$/);
  const ext = (match?.[1] || 'FILE').toUpperCase();
  if (ext === 'PDF') {
    return {
      ext,
      badgeClass: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (ext === 'PPTX' || ext === 'PPT') {
    return {
      ext,
      badgeClass: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800',
    };
  }
  if (ext === 'DOCX' || ext === 'DOC') {
    return {
      ext,
      badgeClass: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-800',
    };
  }
  if (ext === 'XLSX' || ext === 'XLS') {
    return {
      ext,
      badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  return {
    ext,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

export const BahanAjarReaderModal: React.FC<BahanAjarReaderModalProps> = ({
  isOpen,
  onClose,
  perangkatId,
  mapelId,
  mapelNama,
  kelasNama,
  tingkat,
  fase,
  onOpenJurnal,
  isolatedMode = false,
  zIndex = 150
}) => {
  const navigate = useNavigate();
  const [activePertemuanIdx, setActivePertemuanIdx] = useState<number>(0);
  const [isProjectorMode, setIsProjectorMode] = useState<boolean>(false);
  const [activeProjectorTab, setActiveProjectorTab] = useState<ProjectorTab>('PEMANTIK');
  const [activeMateriSlideIdx, setActiveMateriSlideIdx] = useState<number>(0);
  const [fontSizeScale, setFontSizeScale] = useState<number>(1);
  const [selectedModulId, setSelectedModulId] = useState<string>('');
  const isPublicOrigin = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname;
    return (
      !['localhost', '127.0.0.1'].includes(host) &&
      !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    );
  }, []);

  const [readerViewTab, setReaderViewTab] = useState<'SLIDES' | 'PDF' | 'SHARED'>('PDF');
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [useOfficeViewer, setUseOfficeViewer] = useState<boolean>(isPublicOrigin);

  // 1. Auto-detect Tingkat & Fase dari Nama Kelas jika belum disediakan
  const detectedContext = useMemo(() => {
    let resolvedTingkat = tingkat;
    let resolvedFase = fase;

    if (kelasNama) {
      const upper = kelasNama.toUpperCase().trim();
      if (upper.startsWith('XII') || upper.startsWith('12')) {
        resolvedTingkat = 12;
        resolvedFase = 'F';
      } else if (upper.startsWith('XI') || upper.startsWith('11')) {
        resolvedTingkat = 11;
        resolvedFase = 'F';
      } else if (upper.startsWith('X') || upper.startsWith('10')) {
        resolvedTingkat = 10;
        resolvedFase = 'E';
      }
    }

    return {
      tingkat: resolvedTingkat,
      fase: resolvedFase,
      mapel_nama: mapelNama,
      mapel_id: mapelId
    };
  }, [kelasNama, tingkat, fase, mapelNama, mapelId]);

  const effectiveTargetId = isolatedMode
    ? (perangkatId || 'auto')
    : (selectedModulId || perangkatId || mapelId || 'auto');

  useEffect(() => {
    setSelectedModulId('');
    setSelectedFileId('');
    setActivePertemuanIdx(0);
    setActiveMateriSlideIdx(0);
  }, [perangkatId, isOpen]);

  // 2. Fetch Reader Content dengan Context Filter
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['bahanAjarReader', effectiveTargetId, detectedContext.fase, detectedContext.tingkat, detectedContext.mapel_nama],
    queryFn: () => getReaderContent(effectiveTargetId, {
      fase: detectedContext.fase,
      tingkat: detectedContext.tingkat,
      mapel_nama: detectedContext.mapel_nama,
      mapel_id: detectedContext.mapel_id
    }),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000
  });

  const availableModuls: AvailableModulItem[] = useMemo(() => {
    if (isolatedMode) return [];
    return data?.available_moduls || [];
  }, [data, isolatedMode]);

  const pertemuanList: PertemuanItem[] = useMemo(() => {
    return data?.konten || [];
  }, [data]);

  const attachedFiles: AttachedFileItem[] = useMemo(() => {
    const list = (data?.attached_files || []).filter(
      (f) => f.file_url && String(f.file_url).trim() !== 'INTERNAL_DIGITAL_READER'
    );
    if (isolatedMode && perangkatId) {
      return list.filter((f) => f.id === perangkatId);
    }
    return list;
  }, [data, isolatedMode, perangkatId]);

  const sharedFiles: AttachedFileItem[] = useMemo(() => {
    if (isolatedMode) return [];
    return data?.shared_files || [];
  }, [data, isolatedMode]);

  const activeFileList: AttachedFileItem[] = useMemo(() => {
    return readerViewTab === 'SHARED' ? sharedFiles : attachedFiles;
  }, [readerViewTab, sharedFiles, attachedFiles]);

  const selectedFile: AttachedFileItem | undefined = useMemo(() => {
    if (activeFileList.length === 0) return undefined;
    const targetId = selectedFileId || (readerViewTab === 'PDF' ? perangkatId : undefined);
    return (targetId ? activeFileList.find((f) => f.id === targetId) : undefined) || activeFileList[0];
  }, [activeFileList, selectedFileId, readerViewTab, perangkatId]);

  useEffect(() => {
    if (!isLoading) {
      if (attachedFiles.length > 0) setReaderViewTab('PDF');
      else if (sharedFiles.length > 0 && pertemuanList.length === 0) setReaderViewTab('SHARED');
      else setReaderViewTab('SLIDES');
    }
  }, [isLoading, attachedFiles.length, sharedFiles.length, pertemuanList.length]);

  const currentPertemuan: PertemuanItem | undefined = pertemuanList[activePertemuanIdx];

  // Dynamic Slide Deck (Expands Tahap 2 into N separate first-class slides)
  const currentSlideDeck = useMemo(() => {
    if (!currentPertemuan) return [];
    const deck: Array<{
      key: string;
      type: 'PEMANTIK' | 'MATERI' | 'LKPD' | 'REFLEKSI';
      slideNumber: string;
      title: string;
      shortTitle: string;
      materiIdx?: number;
    }> = [];

    // 1. Slide 1: Pemantik & Apersepsi
    deck.push({
      key: 'PEMANTIK',
      type: 'PEMANTIK',
      slideNumber: '1',
      title: '1. Pemantik & Apersepsi',
      shortTitle: '1. Pemantik'
    });

    // 2. Tahap 2: Multi-slides N slots
    const materiSlides = getMateriSlides(currentPertemuan.langkah_kbm?.inti);
    if (materiSlides.length <= 1) {
      deck.push({
        key: 'MATERI_0',
        type: 'MATERI',
        materiIdx: 0,
        slideNumber: '2',
        title: `2. ${materiSlides[0]?.judul || 'Teks Materi Pokok'}`,
        shortTitle: '2. Materi Pokok'
      });
    } else {
      materiSlides.forEach((slide, idx) => {
        const titleStr = slide.judul || `Materi Bagian ${idx + 1}`;
        const short = titleStr.length > 20 ? titleStr.slice(0, 20) + '...' : titleStr;
        deck.push({
          key: `MATERI_${idx}`,
          type: 'MATERI',
          materiIdx: idx,
          slideNumber: `2.${idx + 1}`,
          title: `2.${idx + 1}. ${titleStr}`,
          shortTitle: `2.${idx + 1}. ${short}`
        });
      });
    }

    // 3. Slide LKPD
    deck.push({
      key: 'LKPD',
      type: 'LKPD',
      slideNumber: '3',
      title: '3. Lembar Diskusi / LKPD',
      shortTitle: '3. Diskusi / LKPD'
    });

    // 4. Slide Refleksi
    deck.push({
      key: 'REFLEKSI',
      type: 'REFLEKSI',
      slideNumber: '4',
      title: '4. Refleksi Kelas',
      shortTitle: '4. Refleksi'
    });

    return deck;
  }, [currentPertemuan]);

  const [activeSlideDeckIdx, setActiveSlideDeckIdx] = useState<number>(0);
  const activeSlideInfo = currentSlideDeck[activeSlideDeckIdx] || currentSlideDeck[0];

  // Fullscreen helper
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsProjectorMode(true);
      toast.success('🖥️ Mode Proyektor Layar Penuh Aktif!', { icon: '📽️' });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsProjectorMode(false);
    }
  }, []);

  // Slide navigation handlers
  const handleNextSlide = useCallback(() => {
    if (activeSlideDeckIdx < currentSlideDeck.length - 1) {
      setActiveSlideDeckIdx(prev => prev + 1);
    } else if (activePertemuanIdx < pertemuanList.length - 1) {
      setActivePertemuanIdx(prev => prev + 1);
      setActiveSlideDeckIdx(0);
      toast.success(`Beralih ke Pertemuan ${activePertemuanIdx + 2}`, { icon: '⏭️' });
    }
  }, [activeSlideDeckIdx, currentSlideDeck.length, activePertemuanIdx, pertemuanList.length]);

  const handlePrevSlide = useCallback(() => {
    if (activeSlideDeckIdx > 0) {
      setActiveSlideDeckIdx(prev => prev - 1);
    } else if (activePertemuanIdx > 0) {
      const prevPertemuan = pertemuanList[activePertemuanIdx - 1];
      const prevSlides = getMateriSlides(prevPertemuan?.langkah_kbm?.inti);
      const prevDeckLen = 2 + prevSlides.length + 1; // 1 pemantik + N materi + 1 lkpd + 1 refleksi
      setActivePertemuanIdx(prev => prev - 1);
      setActiveSlideDeckIdx(Math.max(0, prevDeckLen - 1));
    }
  }, [activeSlideDeckIdx, activePertemuanIdx, pertemuanList]);

  // Keyboard navigation for projector slides
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        if (isProjectorMode) handleNextSlide();
      } else if (e.key === 'ArrowLeft') {
        if (isProjectorMode) handlePrevSlide();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isProjectorMode, handleNextSlide, handlePrevSlide]);

  // Reset when modal opens or meeting changes
  useEffect(() => {
    if (isOpen) {
      setActivePertemuanIdx(0);
      setIsProjectorMode(false);
      setActiveSlideDeckIdx(0);
      setSelectedModulId('');
      setReaderViewTab('PDF');
      setSelectedFileId('');
      setUseOfficeViewer(isPublicOrigin);
    }
  }, [isOpen, perangkatId, mapelId, kelasNama, isPublicOrigin]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        onClose();
      }}
      zIndex={zIndex}
      size="full"
      className={cn(
        "h-[98vh] max-h-[98vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden transition-all duration-300",
        isProjectorMode 
          ? "bg-slate-950 border-amber-500/40 text-slate-100 p-0" 
          : "bg-slate-50 dark:bg-slate-900 border-slate-200/90 dark:border-slate-800"
      )}
      title={
        <div className="flex items-center justify-between w-full pr-6 flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className={cn(
              "p-2.5 rounded-2xl shadow-md transition-all",
              isProjectorMode ? "bg-amber-500 text-slate-950 font-black shadow-amber-500/20" : "bg-blue-600 text-white shadow-blue-500/20"
            )}>
              {isProjectorMode ? <Presentation className="w-5 h-5" /> : <BookOpen className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                {/* Module Selector Dropdown if multiple exist */}
                {availableModuls.length > 1 ? (
                  <select
                    value={data?.perangkat?.id || selectedModulId}
                    onChange={(e) => {
                      setSelectedModulId(e.target.value);
                      setActivePertemuanIdx(0);
                      setActiveSlideDeckIdx(0);
                    }}
                    className={cn(
                      "font-black text-sm rounded-xl px-2.5 py-1 border cursor-pointer",
                      isProjectorMode 
                        ? "bg-slate-900 text-amber-300 border-amber-500/40"
                        : "bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-slate-300 dark:border-slate-700"
                    )}
                  >
                    {availableModuls.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.judul} (Fase {m.fase})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className={cn(
                    "font-black text-base tracking-tight",
                    isProjectorMode ? "text-amber-400" : "text-slate-900 dark:text-white"
                  )}>
                    {data?.perangkat?.judul || 'Bahan Ajar Digital & Panduan KBM'}
                  </span>
                )}

                {/* Badges: Fase & Kelas */}
                {kelasNama && (
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 font-black text-[10px]">
                    {kelasNama}
                  </span>
                )}

                {(data?.perangkat?.fase || detectedContext.fase) && (
                  <span className="px-2 py-0.5 rounded-lg bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 font-extrabold text-[10px]">
                    Fase {data?.perangkat?.fase || detectedContext.fase}
                  </span>
                )}

                {isProjectorMode && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-[10px] animate-pulse">
                    📽️ MODE PROYEKTOR AKTIF
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {data?.perangkat?.Mapel?.nama_mapel || detectedContext.mapel_nama || 'Kurikulum Merdeka'} • {pertemuanList.length} Pertemuan • Alokasi {data?.perangkat?.total_alokasi_jp || 18} JP
              </p>
            </div>
          </div>

          {/* Quick Header Controls */}
          <div className="flex items-center gap-2">
            {/* Tab Switcher: Slide Terstruktur vs File Upload vs Perangkat Rekan Guru Lain */}
            {!isProjectorMode && (attachedFiles.length > 0 || sharedFiles.length > 0) && (
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 flex-wrap">
                <button
                  type="button"
                  onClick={() => setReaderViewTab('SLIDES')}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center gap-1",
                    readerViewTab === 'SLIDES'
                      ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  )}
                >
                  <BookOpen size={12} />
                  <span>Slide KBM</span>
                </button>
                {attachedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFileId('');
                      setReaderViewTab('PDF');
                    }}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center gap-1",
                      readerViewTab === 'PDF'
                        ? "bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    )}
                  >
                    <FileText size={12} />
                    <span>File Upload</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-mono">
                      {attachedFiles.length}
                    </span>
                  </button>
                )}
                {sharedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFileId('');
                      setReaderViewTab('SHARED');
                    }}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center gap-1",
                      readerViewTab === 'SHARED'
                        ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    )}
                  >
                    <Users size={12} />
                    <span>Perangkat Rekan Guru Lain</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono">
                      {sharedFiles.length}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Font Scale Controls & Mode Proyektor (Khusus Slide KBM) */}
            {readerViewTab === 'SLIDES' && (
              <>
            <div className="flex items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 shadow-xs">
              <button
                type="button"
                onClick={() => setFontSizeScale(prev => Math.max(0.85, prev - 0.1))}
                className="px-2 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                title="Kecilkan Font"
              >
                A-
              </button>
              <span className="text-[10px] font-mono px-1 text-slate-400 font-bold">
                {Math.round(fontSizeScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setFontSizeScale(prev => Math.min(1.5, prev + 0.1))}
                className="px-2 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                title="Besarkan Font"
              >
                A+
              </button>
            </div>

            {/* Projector / Fullscreen Toggle Button (Khusus Guru, disembunyikan pada mode e-Modul Siswa) */}
            {!isolatedMode && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className={cn(
                  "h-9 px-3.5 rounded-xl font-black text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-md",
                  isProjectorMode
                    ? "bg-amber-500 hover:bg-amber-400 text-slate-950 font-black shadow-amber-500/30"
                    : "bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white shadow-amber-500/20"
                )}
              >
                {isProjectorMode ? <Minimize2 size={14} /> : <Presentation size={14} />}
                <span>{isProjectorMode ? 'Keluar Proyektor' : '📽️ Mode Proyektor'}</span>
              </button>
            )}
              </>
            )}
          </div>
        </div>
      }
    >
      {/* ── MODE 1: PROJECTOR PRESENTATION STAGE (FULLSCREEN PROJEKTOR SISWA) ── */}
      {isProjectorMode ? (
        <div className="flex-1 flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-none">
          {/* Projector Top Slide Tabs (Dynamically Flattened by N Sub-Slides) */}
          <div className="p-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-xl bg-amber-500 text-slate-950 font-black text-xs">
                PERTEMUAN {currentPertemuan?.nomor_pertemuan || activePertemuanIdx + 1}
              </span>
              <span className="text-xs font-bold text-slate-400 max-w-xs sm:max-w-md truncate">
                {currentPertemuan?.topik}
              </span>
            </div>

            {/* Dynamic Stage Tabs */}
            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-2xl border border-slate-800 flex-wrap">
              {currentSlideDeck.map((slide, sIdx) => {
                const isActive = activeSlideDeckIdx === sIdx;
                let activeColor = "bg-amber-500 text-slate-950 shadow-amber-500/20";
                let Icon = HelpCircle;

                if (slide.type === 'MATERI') {
                  activeColor = "bg-blue-600 text-white shadow-blue-500/20";
                  Icon = BookOpen;
                } else if (slide.type === 'LKPD') {
                  activeColor = "bg-emerald-600 text-white shadow-emerald-500/20";
                  Icon = Users;
                } else if (slide.type === 'REFLEKSI') {
                  activeColor = "bg-indigo-600 text-white shadow-indigo-500/20";
                  Icon = Compass;
                }

                return (
                  <button
                    key={slide.key}
                    type="button"
                    onClick={() => setActiveSlideDeckIdx(sIdx)}
                    className={cn(
                      "px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1.5 transition-all cursor-pointer",
                      isActive
                        ? cn(activeColor, "shadow-md scale-102")
                        : "text-slate-400 hover:text-white hover:bg-slate-900"
                    )}
                  >
                    <Icon size={13} />
                    <span>{slide.shortTitle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Projector Slide Body (Giant Display for Students in Back Row) */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 sm:p-10 flex flex-col justify-center max-w-7xl mx-auto w-full">
            {/* SLIDE 1: PERTANYAAN PEMANTIK & APERSEPSI */}
            {activeSlideInfo?.type === 'PEMANTIK' && currentPertemuan && (
              <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300 w-full">
                <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 font-black text-xs uppercase tracking-widest flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-amber-400" />
                  <span>Tahap 1: Pertanyaan Pemantik &amp; Mindful Learning (15 Menit)</span>
                </div>

                <div className="p-6 sm:p-10 rounded-3xl bg-slate-900/90 border-2 border-amber-500/40 shadow-2xl">
                  {currentPertemuan.langkah_kbm?.pendahuluan?.gambar_url ? (
                    /* 2-Kolom Split Layout jika ada Gambar */
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                      <div className="lg:col-span-7 space-y-6">
                        <div className="space-y-2">
                          <span className="text-xs font-black uppercase tracking-wider text-amber-400 font-mono">
                            Pertanyaan Pemantik Diskusi:
                          </span>
                          <p className="text-2xl sm:text-3xl lg:text-4xl font-black text-amber-200 leading-tight italic tracking-tight">
                            "{currentPertemuan.langkah_kbm?.pendahuluan?.kegiatan?.find(k => k.includes('Pemantik'))?.replace(/^Pertanyaan Pemantik:\s*/i, '').replace(/^["'“”«»]+|["'“”«»]+$/g, '') || currentPertemuan.topik}"
                          </p>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-slate-800">
                          {currentPertemuan.langkah_kbm?.pendahuluan?.kegiatan?.filter(k => !k.includes('Pemantik')).map((item, i) => (
                            <div key={i} className="flex items-start gap-3 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800 text-slate-300 text-sm sm:text-base">
                              <span className="text-amber-400 font-black text-base leading-none">▶</span>
                              <p className="font-medium leading-snug">{item}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="lg:col-span-5">
                        <div className="rounded-3xl overflow-hidden border-2 border-amber-500/40 bg-slate-950 shadow-2xl flex flex-col">
                          <img
                            src={resolveProfilePhotoUrl(currentPertemuan.langkah_kbm.pendahuluan.gambar_url)}
                            alt="Foto Pemantik"
                            className="w-full max-h-[420px] object-contain mx-auto bg-slate-950 p-2"
                          />
                          {currentPertemuan.langkah_kbm.pendahuluan.gambar_caption && (
                            <div className="p-3 text-center text-xs sm:text-sm text-amber-300 font-bold italic bg-amber-950/60 border-t border-amber-500/20">
                              {currentPertemuan.langkah_kbm.pendahuluan.gambar_caption}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* 1-Kolom Lebar Tengah jika tanpa Gambar */
                    <div className="space-y-8 max-w-4xl mx-auto text-center">
                      <p className="text-2xl sm:text-4xl lg:text-5xl font-black text-amber-200 leading-tight italic tracking-tight">
                        "{currentPertemuan.langkah_kbm?.pendahuluan?.kegiatan?.find(k => k.includes('Pemantik'))?.replace(/^Pertanyaan Pemantik:\s*/i, '').replace(/^["'“”«»]+|["'“”«»]+$/g, '') || currentPertemuan.topik}"
                      </p>

                      <div className="pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm sm:text-base text-slate-300 text-left">
                        {currentPertemuan.langkah_kbm?.pendahuluan?.kegiatan?.filter(k => !k.includes('Pemantik')).map((item, i) => (
                          <div key={i} className="flex items-start gap-3 bg-slate-950/60 p-4 rounded-2xl border border-slate-800">
                            <span className="text-amber-400 font-bold text-lg leading-none">▶</span>
                            <p className="font-medium leading-normal">{item}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SLIDE 2: TEKS BACAAN POKOK / MATERI INTI (DYNAMIC SUB-SLIDES) */}
            {activeSlideInfo?.type === 'MATERI' && currentPertemuan && (() => {
              const slides = getMateriSlides(currentPertemuan.langkah_kbm?.inti);
              const activeSlide = slides[activeSlideInfo.materiIdx ?? 0] || slides[0];

              return (
                <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300 w-full">
                  <div className="flex items-center justify-between p-3.5 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-300 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-blue-400" />
                      <span className="font-black text-xs uppercase tracking-widest">
                        Tahap 2: Materi Pokok &amp; Eksplorasi Konsep (105 Menit)
                      </span>
                    </div>

                    {slides.length > 1 && (
                      <span className="px-3 py-1 rounded-full bg-blue-600 text-white font-black text-xs shadow-xs">
                        Slide {activeSlideInfo.slideNumber} • Bagian {(activeSlideInfo.materiIdx ?? 0) + 1} dari {slides.length}
                      </span>
                    )}
                  </div>

                  <div className="p-6 sm:p-10 rounded-3xl bg-slate-900/90 border-2 border-blue-500/40 shadow-2xl">
                    {activeSlide.gambar_url ? (
                      /* 2-Kolom Split Layout jika ada Gambar Materi */
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                        <div className="lg:col-span-7 space-y-4 max-h-[560px] overflow-y-auto custom-scrollbar pr-2">
                          <h3 className="text-2xl sm:text-3xl font-black text-blue-300 leading-snug">
                            {activeSlide.judul || currentPertemuan.topik}
                          </h3>

                          <div className="space-y-4 text-base sm:text-lg text-slate-200 leading-relaxed font-normal">
                            {activeSlide.paragraf?.map((p, i) => (
                              <p key={i} className="indent-6 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80">
                                {p}
                              </p>
                            ))}
                          </div>
                        </div>

                        <div className="lg:col-span-5 sticky top-0">
                          <div className="rounded-3xl overflow-hidden border-2 border-blue-500/40 bg-slate-950 shadow-2xl flex flex-col">
                            <img
                              src={resolveProfilePhotoUrl(activeSlide.gambar_url)}
                              alt="Diagram Materi"
                              className="w-full max-h-[460px] object-contain mx-auto bg-slate-950 p-2"
                            />
                            {activeSlide.gambar_caption && (
                              <div className="p-3 text-center text-xs sm:text-sm text-blue-300 font-bold italic bg-blue-950/60 border-t border-blue-500/20">
                                {activeSlide.gambar_caption}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* 1-Kolom Lebar jika tanpa Gambar */
                      <div className="space-y-6 max-w-4xl mx-auto">
                        <h3 className="text-2xl sm:text-3xl font-black text-blue-300 text-center">
                          {activeSlide.judul || currentPertemuan.topik}
                        </h3>

                        <div className="space-y-4 text-base sm:text-lg text-slate-200 leading-relaxed font-normal">
                          {activeSlide.paragraf?.map((p, i) => (
                            <p key={i} className="indent-6 bg-slate-950/50 p-5 rounded-2xl border border-slate-800/80">
                              {p}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* SLIDE 3: LEMBAR KERJA DISKUSI (LKPD) */}
            {activeSlideInfo?.type === 'LKPD' && currentPertemuan && (
              <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300 w-full">
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-black text-xs uppercase tracking-widest flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-400" />
                  <span>Tahap 3: Lembar Kerja Peserta Didik &amp; Diskusi Kelompok</span>
                </div>

                <div className="p-6 sm:p-10 rounded-3xl bg-slate-900/90 border-2 border-emerald-500/40 shadow-2xl">
                  {currentPertemuan.langkah_kbm?.inti?.lkpd?.gambar_url ? (
                    /* 2-Kolom Split Layout jika ada Gambar LKPD */
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                      <div className="lg:col-span-7 space-y-4">
                        <h3 className="text-2xl sm:text-3xl font-black text-emerald-300">
                          {currentPertemuan.langkah_kbm?.inti?.lkpd?.judul || 'Petunjuk Tugas Kelompok'}
                        </h3>

                        <pre className="font-sans text-base sm:text-lg text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-950/80 p-6 rounded-2xl border border-emerald-500/30">
                          {currentPertemuan.langkah_kbm?.inti?.lkpd?.petunjuk}
                        </pre>
                      </div>

                      <div className="lg:col-span-5">
                        <div className="rounded-3xl overflow-hidden border-2 border-emerald-500/40 bg-slate-950 shadow-2xl flex flex-col">
                          <img
                            src={resolveProfilePhotoUrl(currentPertemuan.langkah_kbm.inti.lkpd.gambar_url)}
                            alt="Gambar LKPD"
                            className="w-full max-h-[420px] object-contain mx-auto bg-slate-950 p-2"
                          />
                          {currentPertemuan.langkah_kbm.inti.lkpd.gambar_caption && (
                            <div className="p-3 text-center text-xs sm:text-sm text-emerald-300 font-bold italic bg-emerald-950/60 border-t border-emerald-500/20">
                              {currentPertemuan.langkah_kbm.inti.lkpd.gambar_caption}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* 1-Kolom jika tanpa Gambar */
                    <div className="space-y-6 max-w-4xl mx-auto">
                      <h3 className="text-2xl sm:text-3xl font-black text-emerald-300 text-center">
                        {currentPertemuan.langkah_kbm?.inti?.lkpd?.judul || 'Petunjuk Tugas Kelompok'}
                      </h3>

                      <pre className="font-sans text-base sm:text-xl text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-950 p-6 rounded-2xl border border-emerald-500/30">
                        {currentPertemuan.langkah_kbm?.inti?.lkpd?.petunjuk}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SLIDE 4: REFLEKSI & PENUTUP */}
            {activeSlideInfo?.type === 'REFLEKSI' && currentPertemuan && (
              <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
                <div className="p-4 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-black text-xs uppercase tracking-widest flex items-center gap-2">
                  <Compass className="w-5 h-5 text-indigo-400" />
                  <span>Tahap 4: Refleksi Akhir Pembelajaran &amp; Rangkuman (15 Menit)</span>
                </div>

                <div className="p-8 sm:p-10 rounded-3xl bg-slate-900/90 border-2 border-indigo-500/40 shadow-2xl space-y-6">
                  <div className="space-y-4">
                    {currentPertemuan.langkah_kbm?.penutup?.kegiatan?.map((kg, i) => (
                      <div key={i} className="p-5 rounded-2xl bg-slate-950 border border-indigo-500/30 flex items-start gap-3 text-base sm:text-lg text-slate-200 font-medium">
                        <span className="text-indigo-400 font-black">✔</span>
                        <p>{kg}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Projector Stage Bottom Control Bar */}
          <div className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={handlePrevSlide}
                className="h-10 px-4 rounded-xl font-black text-xs bg-slate-800 hover:bg-slate-700 text-white flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft size={16} />
                <span>Slide Sebelumnya (Panah Kiri)</span>
              </Button>

              <Button
                type="button"
                onClick={handleNextSlide}
                className="h-10 px-4 rounded-xl font-black text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <span>Slide Selanjutnya (Panah Kanan)</span>
                <ChevronRight size={16} />
              </Button>
            </div>

            <Button
              type="button"
              onClick={() => {
                if (currentPertemuan && onOpenJurnal) {
                  onOpenJurnal({
                    judul_materi: currentPertemuan.topik,
                    deskripsi: (currentPertemuan.tujuan_pembelajaran || []).join('. ') || currentPertemuan.topik
                  });
                }
                if (document.fullscreenElement) {
                  document.exitFullscreen().catch(() => {});
                }
                onClose();
                toast.success(`⚡ 1-Klik: Membuka Jurnal untuk '${currentPertemuan?.topik}'`, { icon: '✍️' });
              }}
              className="h-10 px-6 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-2 cursor-pointer shadow-md shadow-emerald-900/40"
            >
              <CheckCircle2 size={16} />
              <span>Selesai Mengajar ➔ Isi Jurnal KBM</span>
            </Button>
          </div>
        </div>
      ) : (readerViewTab === 'PDF' || readerViewTab === 'SHARED') && activeFileList.length > 0 && selectedFile ? (
        /* ── MODE 3: PENAMPIL LAMPIRAN FILE MODUL (SENDIRI / REKAN GURU LAIN) ── */
        <div className="flex flex-1 overflow-hidden">
          {activeFileList.length > 1 && (
            <div className="w-64 sm:w-72 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 p-3 sm:p-4 flex flex-col gap-2 shrink-0 overflow-y-auto custom-scrollbar">
              <div className="flex items-center justify-between px-1 pb-1">
                <span className="text-[11px] font-black tracking-wider uppercase text-slate-400 dark:text-slate-500">
                  {readerViewTab === 'SHARED' ? 'Perangkat Rekan Guru Lain' : 'Lampiran File Modul'}
                </span>
                <span className={cn(
                  'text-[11px] font-black font-mono',
                  readerViewTab === 'SHARED' ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600 dark:text-rose-400'
                )}>
                  {activeFileList.length} File
                </span>
              </div>
              {activeFileList.map((file) => {
                const isSelected = file.id === selectedFile.id;
                const fmt = getFileFormatMeta(file.file_url);
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFileId(file.id)}
                    className={cn(
                      "p-3 rounded-2xl text-left transition-all cursor-pointer border flex flex-col gap-1 text-xs",
                      isSelected
                        ? "bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 shadow-sm"
                        : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/60 dark:border-slate-800/60 hover:bg-slate-100"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {file.jenis || 'MODUL'}
                        </span>
                        <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase border font-mono", fmt.badgeClass)}>
                          {fmt.ext}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 shrink-0">
                        Fase {file.fase || 'E'}
                      </span>
                    </div>
                    <p className="font-bold text-xs text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug pt-0.5">
                      {file.judul}
                    </p>
                    <span className="text-[10px] text-slate-500 truncate">
                      {file.guru_nama || '-'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex-1 flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950">
            {/* Bar Info File Modul */}
            <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {selectedFile.jenis || 'MODUL'}
                  </span>
                  {(() => {
                    const fmt = getFileFormatMeta(selectedFile.file_url);
                    return (
                      <span className={cn("px-2 py-0.5 rounded-md text-[10px] font-black uppercase border font-mono", fmt.badgeClass)}>
                        Asli: {fmt.ext}
                      </span>
                    );
                  })()}
                  <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                    {selectedFile.judul}
                  </h4>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pengunggah: {selectedFile.guru_nama || '-'} • Fase {selectedFile.fase || 'E'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {(() => {
                  const fmt = getFileFormatMeta(selectedFile.file_url);
                  const isOriginalPdf = fmt.ext === 'PDF';
                  const isOfficeFile = ['PPT', 'PPTX', 'DOC', 'DOCX', 'XLS', 'XLSX'].includes(fmt.ext);
                  const previewSrc =
                    selectedFile.preview_pdf_url ||
                    (isOriginalPdf ? selectedFile.file_url : null);
                  const openTarget = previewSrc || selectedFile.file_url;
                  return (
                    <>
                      {isOfficeFile && isPublicOrigin && (
                        <button
                          type="button"
                          onClick={() => setUseOfficeViewer((prev) => !prev)}
                          title="Gunakan Microsoft Office Online Viewer agar SmartArt & animasi PowerPoint tampil presisi (membutuhkan akses internet publik)"
                          className={cn(
                            "h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors",
                            useOfficeViewer
                              ? "bg-orange-600 text-white border-orange-600 shadow-xs"
                              : "bg-orange-50 hover:bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800"
                          )}
                        >
                          <Presentation size={13} />
                          <span>{useOfficeViewer ? 'Kembali ke PDF' : 'Office Viewer'}</span>
                        </button>
                      )}
                      {!isOriginalPdf && (
                        <a
                          href={resolveProfilePhotoUrl(selectedFile.file_url) || selectedFile.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className="h-8 px-3 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
                        >
                          <Download size={13} />
                          <span>Unduh Asli (.{fmt.ext.toLowerCase()})</span>
                        </a>
                      )}
                      {previewSrc && (
                        <a
                          href={resolveProfilePhotoUrl(openTarget) || openTarget}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
                        >
                          <ExternalLink size={13} />
                          <span>Buka PDF di Tab Baru</span>
                        </a>
                      )}
                    </>
                  );
                })()}
                {onOpenJurnal && (
                  <Button
                    type="button"
                    onClick={() => {
                      onOpenJurnal({
                        judul_materi: selectedFile.judul,
                        deskripsi: `Mengajar menggunakan lampiran modul ${selectedFile.jenis || 'Perangkat Ajar'}: ${selectedFile.judul}`,
                      });
                      onClose();
                    }}
                    className="h-8 px-3.5 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 size={14} />
                    <span>Isi Jurnal KBM</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Inline Viewer (Office Online Viewer jika aktif, atau PDF hasil konversi / asli) */}
            {(() => {
              const fmt = getFileFormatMeta(selectedFile.file_url);
              const isOfficeFile = ['PPT', 'PPTX', 'DOC', 'DOCX', 'XLS', 'XLSX'].includes(fmt.ext);
              const resolvedRaw = resolveProfilePhotoUrl(selectedFile.file_url) || selectedFile.file_url;
              if (useOfficeViewer && isOfficeFile && typeof window !== 'undefined') {
                const absUrl = new URL(resolvedRaw, window.location.origin).toString();
                const officeEmbedUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(absUrl)}`;
                return (
                  <iframe
                    key={`${selectedFile.id}-office`}
                    src={officeEmbedUrl}
                    title={`${selectedFile.judul} (Office Viewer)`}
                    className="w-full flex-1 border-0 bg-white"
                  />
                );
              }
              const previewSrc =
                selectedFile.preview_pdf_url ||
                (String(selectedFile.file_url || '').toLowerCase().includes('.pdf')
                  ? selectedFile.file_url
                  : null);
              if (previewSrc) {
                const resolvedPdf = resolveProfilePhotoUrl(previewSrc) || previewSrc;
                const pdfViewerUrl = resolvedPdf.includes('#') ? resolvedPdf : `${resolvedPdf}#navpanes=0&view=FitH`;
                return (
                  <iframe
                    key={selectedFile.id}
                    src={pdfViewerUrl}
                    title={selectedFile.judul}
                    className="w-full flex-1 border-0 bg-white"
                  />
                );
              }
              return (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <FileText className="w-12 h-12 text-slate-400" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    Pratinjau langsung belum tersedia untuk berkas ini (silakan unduh atau buka file aslinya).
                  </p>
                  <a
                    href={resolveProfilePhotoUrl(selectedFile.file_url) || selectedFile.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="h-9 px-4 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5"
                  >
                    <Download size={14} />
                    <span>Unduh / Buka Dokumen</span>
                  </a>
                </div>
              );
            })()}
          </div>
        </div>
      ) : (
        /* ── MODE 2: DESKTOP / TABLET READER VIEW ── */
        <div className="flex flex-1 overflow-hidden">
          {/* ── SIDEBAR KIRI: DAFTAR PERTEMUAN (Navigasi KBM) ── */}
          <div className="w-64 sm:w-72 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 p-3 sm:p-4 flex flex-col gap-2 shrink-0 overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[11px] font-black tracking-wider uppercase text-slate-400 dark:text-slate-500">
                Agenda Pertemuan
              </span>
              <span className="text-[11px] font-black text-blue-600 dark:text-blue-400 font-mono">
                {activePertemuanIdx + 1} / {pertemuanList.length || 1}
              </span>
            </div>

            {isLoading && (
              <div className="space-y-2 py-4">
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ))}
              </div>
            )}

            {!isLoading && pertemuanList.length === 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 text-center space-y-1 text-amber-800 dark:text-amber-200 text-xs">
                <Sparkles className="w-5 h-5 mx-auto text-amber-500 mb-1" />
                <p className="font-bold">Belum ada data materi</p>
                <p className="text-[11px] opacity-80">Gunakan preset nasional atau generate AI.</p>
              </div>
            )}

            {!isLoading && pertemuanList.map((pt, idx) => {
              const isActive = idx === activePertemuanIdx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActivePertemuanIdx(idx)}
                  className={cn(
                    "p-3 rounded-2xl text-left transition-all cursor-pointer border flex flex-col gap-1 text-xs relative",
                    isActive
                      ? "bg-blue-50 dark:bg-blue-950/70 border-blue-300 dark:border-blue-700 shadow-sm"
                      : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/60 dark:border-slate-800/60 hover:bg-slate-100"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className={cn(
                      "font-black text-[11px] px-2 py-0.5 rounded-md",
                      isActive
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold"
                    )}>
                      Pertemuan {pt.nomor_pertemuan || idx + 1}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 font-mono">
                      {pt.alokasi_jp || 3} JP ({pt.durasi_menit || 135}m)
                    </span>
                  </div>
                  <p className={cn(
                    "font-bold text-xs line-clamp-2 leading-snug pt-0.5",
                    isActive ? "text-blue-900 dark:text-blue-100" : "text-slate-700 dark:text-slate-300"
                  )}>
                    {pt.topik}
                  </p>
                </button>
              );
            })}
          </div>

          {/* ── AREA UTAMA: CLASSROOM TEACHING READER CONTENT ── */}
          <div className="flex-1 flex flex-col overflow-hidden bg-white dark:bg-slate-950">
            {isLoading && (
              <div className="flex-1 flex items-center justify-center p-12 text-slate-400 gap-2">
                <span className="animate-spin text-2xl">⏳</span>
                <span className="font-bold text-sm">Memuat materi bahan ajar...</span>
              </div>
            )}

            {!isLoading && pertemuanList.length === 0 && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-lg mx-auto space-y-4 animate-in fade-in">
                <div className="w-16 h-16 rounded-3xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-lg shadow-indigo-500/10">
                  <BookOpen className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-black text-slate-800 dark:text-white">
                    Belum Ada Modul Ajar Digital Tersimpan
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Mata pelajaran <strong className="text-slate-700 dark:text-slate-200">{detectedContext.mapel_nama || 'ini'}</strong> ({kelasNama ? `${kelasNama} • ` : ''}Fase {detectedContext.fase || 'E'}) belum memiliki perangkat ajar digital terdaftar di database.
                  </p>
                </div>
                {!isolatedMode && (
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/dashboard?tab=ringkasan&subtab=perangkat');
                      }}
                      className="h-9 px-4 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 transition-all shadow-md shadow-blue-500/20 cursor-pointer"
                    >
                      <span>+ Buat / Unggah Modul Ajar</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {!isLoading && currentPertemuan && (
              <div
                className="flex-1 overflow-y-auto custom-scrollbar p-5 sm:p-8 space-y-6"
                style={{ fontSize: `${fontSizeScale * 100}%` }}
              >
                {/* Header Pertemuan */}
                <div className="p-5 rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white shadow-lg shadow-blue-500/10 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-xl bg-white/20 backdrop-blur-xs font-black text-xs">
                        PERTEMUAN {currentPertemuan.nomor_pertemuan}
                      </span>
                      <span className="flex items-center gap-1 text-xs font-bold text-blue-100">
                        <Clock size={13} />
                        <span>{currentPertemuan.alokasi_jp} JP • {currentPertemuan.durasi_menit} Menit</span>
                      </span>
                    </div>
                  </div>
                  <h2 className="text-lg sm:text-xl font-black tracking-tight leading-snug">
                    {currentPertemuan.topik}
                  </h2>
                  {currentPertemuan.tujuan_pembelajaran && currentPertemuan.tujuan_pembelajaran.length > 0 && (
                    <div className="pt-2 border-t border-white/15 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                        Tujuan Pembelajaran:
                      </span>
                      <ul className="list-disc list-inside space-y-0.5 text-xs text-blue-50 font-medium">
                        {currentPertemuan.tujuan_pembelajaran.map((tp, i) => (
                          <li key={i}>{tp}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* ── 1. PENDAHULUAN & PERTANYAAN PEMANTIK (Khusus Panduan Mengajar Guru) ── */}
                {!isolatedMode && currentPertemuan.langkah_kbm?.pendahuluan && (
                  <div className="p-5 rounded-3xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-black text-sm">
                        <HelpCircle className="w-4 h-4 text-amber-600" />
                        <span>1. Pendahuluan, Apersepsi &amp; Pertanyaan Pemantik</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200 font-black text-xs font-mono">
                        {currentPertemuan.langkah_kbm.pendahuluan.durasi_menit || 15} Menit
                      </span>
                    </div>

                    <div className="space-y-2">
                      {currentPertemuan.langkah_kbm.pendahuluan.kegiatan.map((kg, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                          <span className="text-amber-600 font-bold">▶</span>
                          <p>{kg}</p>
                        </div>
                      ))}
                    </div>

                    {currentPertemuan.langkah_kbm.pendahuluan.gambar_url && (
                      <div className="rounded-2xl overflow-hidden border border-amber-200 dark:border-amber-900/60 max-w-md mt-2 bg-slate-900/40">
                        <img
                          src={resolveProfilePhotoUrl(currentPertemuan.langkah_kbm.pendahuluan.gambar_url)}
                          alt="Foto Pemantik"
                          className="w-full max-h-56 object-cover"
                        />
                        {currentPertemuan.langkah_kbm.pendahuluan.gambar_caption && (
                          <p className="p-1.5 text-[10px] text-amber-900 dark:text-amber-200 italic text-center font-medium bg-amber-100/80 dark:bg-amber-950/80">
                            {currentPertemuan.langkah_kbm.pendahuluan.gambar_caption}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ── 2. KEGIATAN INTI & TEKS BACAAN MATERI ── */}
                {currentPertemuan.langkah_kbm?.inti && (
                  isolatedMode ? (
                    <div className="space-y-4">
                      {/* Materi Bacaan / Slide Pokok Siswa */}
                      {getMateriSlides(currentPertemuan.langkah_kbm.inti).map((slide, sIdx) => (
                        <div
                          key={slide.id || sIdx}
                          className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900/60 shadow-xs space-y-3"
                        >
                          <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-black text-xs uppercase tracking-wider">
                            <BookOpen size={14} />
                            <span>Materi Belajar: {slide.judul}</span>
                          </div>

                          {slide.gambar_url && (
                            <div className="rounded-2xl overflow-hidden border border-blue-200 dark:border-blue-900 max-w-xl my-2 bg-slate-900/40">
                              <img
                                src={resolveProfilePhotoUrl(slide.gambar_url)}
                                alt={slide.judul}
                                className="w-full max-h-72 object-contain bg-slate-950"
                              />
                              {slide.gambar_caption && (
                                <p className="p-1.5 text-[10px] text-blue-900 dark:text-blue-200 italic text-center font-medium bg-blue-100/80 dark:bg-blue-950/80">
                                  {slide.gambar_caption}
                                </p>
                              )}
                            </div>
                          )}

                          <div className="space-y-2 text-xs text-slate-800 dark:text-slate-200 leading-relaxed font-normal">
                            {(slide.paragraf || []).map((p, idx) => (
                              <p key={idx} className="indent-4">{p}</p>
                            ))}
                          </div>
                        </div>
                      ))}

                      {/* LKPD / Lembar Latihan Siswa */}
                      {currentPertemuan.langkah_kbm.inti.lkpd && (
                        <div className="p-5 rounded-3xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-2.5">
                          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-black text-xs uppercase tracking-wider">
                            <Users size={14} />
                            <span>Lembar Kerja / Latihan: {currentPertemuan.langkah_kbm.inti.lkpd.judul}</span>
                          </div>

                          {currentPertemuan.langkah_kbm.inti.lkpd.gambar_url && (
                            <div className="rounded-2xl overflow-hidden border border-emerald-200 dark:border-emerald-900 max-w-md my-2 bg-slate-900/40">
                              <img
                                src={resolveProfilePhotoUrl(currentPertemuan.langkah_kbm.inti.lkpd.gambar_url)}
                                alt="Gambar LKPD"
                                className="w-full max-h-60 object-contain bg-slate-950"
                              />
                              {currentPertemuan.langkah_kbm.inti.lkpd.gambar_caption && (
                                <p className="p-1.5 text-[10px] text-emerald-900 dark:text-emerald-200 italic text-center font-medium bg-emerald-100/80 dark:bg-emerald-950/80">
                                  {currentPertemuan.langkah_kbm.inti.lkpd.gambar_caption}
                                </p>
                              )}
                            </div>
                          )}

                          <pre className="font-sans text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                            {currentPertemuan.langkah_kbm.inti.lkpd.petunjuk}
                          </pre>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-5 rounded-3xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-blue-900 dark:text-blue-300 font-black text-sm">
                        <FileText className="w-4 h-4 text-blue-600" />
                        <span>2. Kegiatan Inti &amp; Eksplorasi Konsep</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-blue-100 dark:bg-blue-900 text-blue-900 dark:text-blue-200 font-black text-xs font-mono">
                        {currentPertemuan.langkah_kbm.inti.durasi_menit || 105} Menit
                      </span>
                    </div>

                    {/* Runtutan Kegiatan Inti */}
                    <div className="space-y-2">
                      {currentPertemuan.langkah_kbm.inti.kegiatan.map((kg, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                          <span className="text-blue-600 font-bold">•</span>
                          <p>{kg}</p>
                        </div>
                      ))}
                    </div>

                    {/* Teks Bacaan Materi (Jika ada) */}
                    {currentPertemuan.langkah_kbm.inti.teks_bacaan && (
                      <div className="p-5 rounded-2xl bg-white dark:bg-slate-950 border border-blue-200 dark:border-blue-900/60 shadow-xs space-y-3">
                        <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-black text-xs uppercase tracking-wider">
                          <BookOpen size={14} />
                          <span>Teks Bacaan Siswa: {currentPertemuan.langkah_kbm.inti.teks_bacaan.judul}</span>
                        </div>

                        {currentPertemuan.langkah_kbm.inti.teks_bacaan.gambar_url && (
                          <div className="rounded-2xl overflow-hidden border border-blue-200 dark:border-blue-900 max-w-lg my-2 bg-slate-900/40">
                            <img
                              src={resolveProfilePhotoUrl(currentPertemuan.langkah_kbm.inti.teks_bacaan.gambar_url)}
                              alt="Diagram Materi"
                              className="w-full max-h-72 object-contain bg-slate-950"
                            />
                            {currentPertemuan.langkah_kbm.inti.teks_bacaan.gambar_caption && (
                              <p className="p-1.5 text-[10px] text-blue-900 dark:text-blue-200 italic text-center font-medium bg-blue-100/80 dark:bg-blue-950/80">
                                {currentPertemuan.langkah_kbm.inti.teks_bacaan.gambar_caption}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="space-y-2 text-xs text-slate-800 dark:text-slate-200 leading-relaxed font-normal">
                          {currentPertemuan.langkah_kbm.inti.teks_bacaan.paragraf.map((p, idx) => (
                            <p key={idx} className="indent-4">{p}</p>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* LKPD / Tugas Siswa (Jika ada) */}
                    {currentPertemuan.langkah_kbm.inti.lkpd && (
                      <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-2">
                        <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-black text-xs">
                          <Users size={14} />
                          <span>{currentPertemuan.langkah_kbm.inti.lkpd.judul}</span>
                        </div>

                        {currentPertemuan.langkah_kbm.inti.lkpd.gambar_url && (
                          <div className="rounded-2xl overflow-hidden border border-emerald-200 dark:border-emerald-900 max-w-md my-2 bg-slate-900/40">
                            <img
                              src={resolveProfilePhotoUrl(currentPertemuan.langkah_kbm.inti.lkpd.gambar_url)}
                              alt="Gambar LKPD"
                              className="w-full max-h-60 object-contain bg-slate-950"
                            />
                            {currentPertemuan.langkah_kbm.inti.lkpd.gambar_caption && (
                              <p className="p-1.5 text-[10px] text-emerald-900 dark:text-emerald-200 italic text-center font-medium bg-emerald-100/80 dark:bg-emerald-950/80">
                                {currentPertemuan.langkah_kbm.inti.lkpd.gambar_caption}
                              </p>
                            )}
                          </div>
                        )}

                        <pre className="font-sans text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {currentPertemuan.langkah_kbm.inti.lkpd.petunjuk}
                        </pre>
                      </div>
                    )}
                    </div>
                  )
                )}

                {/* ── 3. PENUTUP & REFLEKSI (Khusus Panduan Mengajar Guru) ── */}
                {!isolatedMode && currentPertemuan.langkah_kbm?.penutup && (
                  <div className="p-5 rounded-3xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/50 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-indigo-900 dark:text-indigo-200 font-black text-sm">
                        <Compass className="w-4 h-4 text-indigo-600" />
                        <span>3. Penutup, Refleksi &amp; Rangkuman</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-200/80 dark:bg-indigo-900 text-indigo-900 dark:text-indigo-200 font-black text-xs font-mono">
                        {currentPertemuan.langkah_kbm.penutup.durasi_menit || 15} Menit
                      </span>
                    </div>

                    <div className="space-y-2">
                      {currentPertemuan.langkah_kbm.penutup.kegiatan.map((kg, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                          <span className="text-indigo-600 font-bold">✔</span>
                          <p>{kg}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── STICKY FOOTER TOOLBAR MENGJAR ── */}
            <div className="p-4 sm:p-5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              {/* Navigasi Prev/Next Pertemuan */}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={activePertemuanIdx === 0}
                  onClick={() => setActivePertemuanIdx(prev => Math.max(0, prev - 1))}
                  className="h-10 px-3 rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                  <span className="hidden sm:inline">Pertemuan Sebelumnya</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={activePertemuanIdx === pertemuanList.length - 1}
                  onClick={() => setActivePertemuanIdx(prev => Math.min(pertemuanList.length - 1, prev + 1))}
                  className="h-10 px-3 rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <span className="hidden sm:inline">Pertemuan Selanjutnya</span>
                  <ChevronRight size={14} />
                </Button>
              </div>

              {/* Aksi Selesai Mengajar (Guru) atau Tutup (Siswa) */}
              <div className="flex items-center gap-2">
                {isolatedMode ? (
                  <Button
                    type="button"
                    onClick={onClose}
                    className="h-10 px-5 rounded-xl font-black text-xs bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-500/20 flex items-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 size={15} />
                    <span>Selesai Membaca</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => {
                      if (currentPertemuan) {
                        if (onOpenJurnal) {
                          onOpenJurnal({
                            judul_materi: currentPertemuan.topik,
                            deskripsi: (currentPertemuan.tujuan_pembelajaran || []).join('. ') || currentPertemuan.topik
                          });
                        }
                        onClose();
                        toast.success(`⚡ 1-Klik: Membuka Jurnal untuk '${currentPertemuan.topik}'`, { icon: '✍️' });
                      }
                    }}
                    className="h-10 px-5 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-500/20 flex items-center gap-2 cursor-pointer active:scale-98"
                  >
                    <CheckCircle2 size={15} />
                    <span>Selesai Mengajar ➔ Isi Jurnal KBM</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
