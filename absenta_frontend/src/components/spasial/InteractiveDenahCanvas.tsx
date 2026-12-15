import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Wand2, Plus, Search, MapPin, Navigation, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { DenahNodeCard } from './DenahNodeCard';
import { DenahPaletteSidebar, UnassignedRoomItem } from './DenahPaletteSidebar';
import { DenahPrintModal } from './DenahPrintModal';
import { DenahConfigModal } from './DenahConfigModal';
import { InteractiveDenahCanvasToolbar } from './InteractiveDenahCanvasToolbar';
import { DenahMapGuideLayer } from './DenahMapGuideLayer';
import { DenahMapGuideFloatingBar } from './DenahMapGuideFloatingBar';
import { DenahImageGuideLayer } from './DenahImageGuideLayer';
import { DenahImageGuideFloatingBar } from './DenahImageGuideFloatingBar';
import { DenahBatchActionBar, type DenahNodeStyleUpdate } from './DenahBatchActionBar';
import { DenahMobileNavigationSheet } from './DenahMobileNavigationSheet';
import { DenahVerticalFloorStepper } from './DenahVerticalFloorStepper';
import { DenahMobilePaletteDrawer } from './DenahMobilePaletteDrawer';
import { useDenahInteraction } from './useDenahInteraction';
import { generateAutoFloorplan } from './denahAutoLayout';
import { updateDenah } from '../../api/spasial.api';
import type {
  DenahElementNode,
  DenahSpasial,
  DenahMapGuideConfig,
  DenahImageGuideConfig,
} from '../../types/spasial.types';
import { detectNodeTingkat, TINGKAT_STYLES } from './denahTingkatHelper';

interface InteractiveDenahCanvasProps {
  denah: DenahSpasial;
  unassignedRooms?: UnassignedRoomItem[];
  onSaveSuccess?: (updated: DenahSpasial) => void;
  isReadOnly?: boolean;
  denahList?: DenahSpasial[];
  onSelectDenah?: (denah: DenahSpasial) => void;
  onCreateNewDenah?: () => void;
  onCloneDenah?: () => void;
  onTogglePublish?: (denah: DenahSpasial) => void;
  onClose?: () => void;
  highlightRoomCode?: string | null;
  highlightLabel?: string;
  eventName?: string;
}

export const extractMapGuideConfig = (elements?: any[], denahId?: string): DenahMapGuideConfig => {
  // 1. Coba dari elemen database metadata
  if (Array.isArray(elements)) {
    const metaNode = elements.find((el: any) => el?.id === '__MAP_GUIDE_CONFIG__');
    if (metaNode && metaNode.catatan) {
      try {
        const parsed = JSON.parse(metaNode.catatan);
        if (parsed && typeof parsed.lat === 'number') {
          return {
            ...parsed,
            enabled: parsed.enabled !== false,
          };
        }
      } catch (_) {}
    }
  }

  // 2. Coba dari localStorage
  if (denahId) {
    try {
      const saved = localStorage.getItem(`absenta_denah_map_${denahId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.lat === 'number') {
          return {
            ...parsed,
            enabled: parsed.enabled !== false,
          };
        }
      }
    } catch (_) {}
  }

  // 3. Default Satelit Sekolah Aktif (Google Hybrid Realistis)
  return {
    enabled: true,
    lat: -6.6548,
    lng: 107.3912,
    zoom: 18.5,
    opacity: 0.85,
    layer: 'google_hybrid',
    is_locked: true,
    location_name: 'Kampus SMKN 1 Plered Purwakarta',
  };
};

export const extractImageGuideConfig = (
  elements?: any[],
  denahId?: string
): DenahImageGuideConfig => {
  // 1. Coba dari elemen database metadata
  if (Array.isArray(elements)) {
    const metaNode = elements.find((el: any) => el?.id === '__IMAGE_GUIDE_CONFIG__');
    if (metaNode && metaNode.catatan) {
      try {
        const parsed = JSON.parse(metaNode.catatan);
        if (parsed && typeof parsed.url === 'string') {
          return {
            enabled: parsed.enabled !== false,
            url: parsed.url,
            file_name: parsed.file_name,
            opacity: typeof parsed.opacity === 'number' ? parsed.opacity : 0.85,
            x: typeof parsed.x === 'number' ? parsed.x : 0,
            y: typeof parsed.y === 'number' ? parsed.y : 0,
            scale: typeof parsed.scale === 'number' ? parsed.scale : 1,
            rotation: typeof parsed.rotation === 'number' ? parsed.rotation : 0,
            fit: parsed.fit || 'contain',
            is_locked: parsed.is_locked !== false,
          };
        }
      } catch (_) {}
    }
  }

  // 2. Coba dari localStorage
  if (denahId) {
    try {
      const saved = localStorage.getItem(`absenta_denah_image_${denahId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.url === 'string') {
          return {
            enabled: parsed.enabled !== false,
            url: parsed.url,
            file_name: parsed.file_name,
            opacity: typeof parsed.opacity === 'number' ? parsed.opacity : 0.85,
            x: typeof parsed.x === 'number' ? parsed.x : 0,
            y: typeof parsed.y === 'number' ? parsed.y : 0,
            scale: typeof parsed.scale === 'number' ? parsed.scale : 1,
            rotation: typeof parsed.rotation === 'number' ? parsed.rotation : 0,
            fit: parsed.fit || 'contain',
            is_locked: parsed.is_locked !== false,
          };
        }
      }
    } catch (_) {}
  }

  return {
    enabled: false,
    url: '',
    opacity: 0.85,
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    fit: 'contain',
    is_locked: true,
  };
};

export const InteractiveDenahCanvas: React.FC<InteractiveDenahCanvasProps> = ({
  denah,
  unassignedRooms = [],
  onSaveSuccess,
  isReadOnly = false,
  denahList,
  onSelectDenah,
  onCreateNewDenah,
  onCloneDenah,
  onTogglePublish,
  onClose,
  highlightRoomCode,
  highlightLabel,
  eventName = 'Ujian CBT',
}) => {
  // Canvas dimulai dari elemen tersimpan (filter metadata peta & gambar). Jika kosong, gunakan auto-floorplan agar canvas tidak hampa
  const rawElements = Array.isArray(denah.elements) ? denah.elements : [];
  const realNodes = rawElements.filter(
    (el: any) => el?.id !== '__MAP_GUIDE_CONFIG__' && el?.id !== '__IMAGE_GUIDE_CONFIG__'
  );
  const initialNodes = realNodes.length > 0 ? realNodes : generateAutoFloorplan(unassignedRooms);

  const [nodes, setNodes] = useState<DenahElementNode[]>(initialNodes);
  const [scale, setScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 40, y: 40 });
  const [isSaving, setIsSaving] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isLightMode, setIsLightMode] = useState(true);
  // Default tutup sidebar pada mode baca-saja (Siswa CBT), saat ada highlight ruang, atau di layar mobile agar fokus 100% ke peta/kanvas
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() => {
    if (isReadOnly || Boolean(highlightRoomCode)) return false;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return false;
    return true;
  });
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [dirSearch, setDirSearch] = useState('');
  const [dirTingkatFilter, setDirTingkatFilter] = useState<number | 'ALL'>('ALL');

  // Satellite Map Guide State (Disinkronkan otomatis dari database denah)
  const [mapGuideConfig, setMapGuideConfig] = useState<DenahMapGuideConfig>(() =>
    extractMapGuideConfig(denah.elements, denah.id)
  );

  useEffect(() => {
    setMapGuideConfig(extractMapGuideConfig(denah.elements, denah.id));
  }, [denah.id, denah.elements]);
  const [isMapGuideOpen, setIsMapGuideOpen] = useState(false);

  // Blueprint Image Guide State (Disinkronkan otomatis dari database denah)
  const [imageGuideConfig, setImageGuideConfig] = useState<DenahImageGuideConfig>(() =>
    extractImageGuideConfig(denah.elements, denah.id)
  );

  useEffect(() => {
    setImageGuideConfig(extractImageGuideConfig(denah.elements, denah.id));
  }, [denah.id, denah.elements]);
  const [isImageGuideOpen, setIsImageGuideOpen] = useState(false);

  // Transparansi Kotak Ruangan: Kaca Transparan agar kanvas peta satelit / gambar tidak terblokir
  const [isBoxTransparent, setIsBoxTransparent] = useState<boolean>(() => {
    const hasMap = Boolean(extractMapGuideConfig(denah.elements, denah.id)?.enabled);
    const hasImg = Boolean(extractImageGuideConfig(denah.elements, denah.id)?.enabled && extractImageGuideConfig(denah.elements, denah.id)?.url);
    return hasMap || hasImg;
  });
  const [boxOpacity, setBoxOpacity] = useState<number>(0.85);

  const hasActiveImageGuide = Boolean(imageGuideConfig.enabled && imageGuideConfig.url);

  const effectiveBoxTransparent =
    boxOpacity < 0.95 &&
    (isBoxTransparent ||
      (mapGuideConfig.enabled && !hasActiveImageGuide) ||
      hasActiveImageGuide);

  // History for Undo/Redo
  const [history, setHistory] = useState<DenahElementNode[][]>([initialNodes]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const canvasRef = useRef<HTMLDivElement>(null);

  const pushHistory = useCallback(
    (newNodes: DenahElementNode[]) => {
      setHistory((prev) => {
        const next = prev.slice(0, historyIdx + 1);
        next.push(newNodes);
        return next;
      });
      setHistoryIdx((prev) => prev + 1);
      setNodes(newNodes);
    },
    [historyIdx]
  );

  const handleUndo = useCallback(() => {
    if (historyIdx > 0) {
      const targetIdx = historyIdx - 1;
      setHistoryIdx(targetIdx);
      setNodes(history[targetIdx]);
      toast('Mengurungkan posisi kotak (Undo)', { icon: '↩️' });
    }
  }, [historyIdx, history]);

  const handleRedo = useCallback(() => {
    if (historyIdx < history.length - 1) {
      const targetIdx = historyIdx + 1;
      setHistoryIdx(targetIdx);
      setNodes(history[targetIdx]);
      toast('Mengulangi posisi kotak (Redo)', { icon: '↪️' });
    }
  }, [historyIdx, history]);

  // Keyboard shortcut Ctrl+Z (Undo) and Ctrl+Y (Redo)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? handleRedo() : handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  const snap = (val: number, step = 20) => Math.round(val / step) * step;

  // Add room node from palette (Diletakkan di tengah viewport pandangan mata saat ini)
  const handleAddRoomNode = (room: UnassignedRoomItem) => {
    const existing = nodes.find((n) => n.kelas_id === room.kelas_id);
    if (existing) {
      setSelectedNodeIds([existing.id]);
      if (canvasRef.current) {
        const w = canvasRef.current.clientWidth || 800;
        const h = canvasRef.current.clientHeight || 600;
        setPanOffset({
          x: Math.round(w / 2 - (existing.x + existing.width / 2) * scale),
          y: Math.round(h / 2 - (existing.y + existing.height / 2) * scale),
        });
      }
      toast('Ruang ini sudah ada di denah (kamera dipusatkan)', { icon: '📍' });
      return;
    }

    const detectedTingkat =
      room.tingkat ||
      detectNodeTingkat({ label_sub: room.kelas_nama, catatan: room.nama_ruang });

    const viewportCenterX = canvasRef.current
      ? Math.max(40, snap(Math.round((-panOffset.x + canvasRef.current.clientWidth / 2) / scale - 50)))
      : snap(80 + (nodes.length % 5) * 40);
    const viewportCenterY = canvasRef.current
      ? Math.max(40, snap(Math.round((-panOffset.y + canvasRef.current.clientHeight / 2) / scale - 30)))
      : snap(80 + Math.floor(nodes.length / 5) * 40);

    const newNode: DenahElementNode = {
      id: `node-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      x: viewportCenterX,
      y: viewportCenterY,
      width: 100,
      height: 60,
      rotation: 0,
      label_utama: room.slot_ruang || 'R.XX',
      label_sub: room.kelas_nama,
      kategori_ruang: 'RUANG_UJIAN',
      kelas_id: room.kelas_id,
      catatan: room.nama_ruang,
      tingkat: detectedTingkat || undefined,
    };

    pushHistory([...nodes, newNode]);
    setSelectedNodeIds([newNode.id]);
    toast.success(`Menambahkan ${room.slot_ruang || ''} ${room.kelas_nama}`);
  };

  // Add virtual node
  const handleAddVirtualNode = (virtual: Omit<DenahElementNode, 'id' | 'x' | 'y'>) => {
    const vW = virtual.width || 100;
    const vH = virtual.height || 60;
    const viewportCenterX = canvasRef.current
      ? Math.max(40, snap(Math.round((-panOffset.x + canvasRef.current.clientWidth / 2) / scale - vW / 2)))
      : snap(120);
    const viewportCenterY = canvasRef.current
      ? Math.max(40, snap(Math.round((-panOffset.y + canvasRef.current.clientHeight / 2) / scale - vH / 2)))
      : snap(120);

    const newNode: DenahElementNode = {
      ...virtual,
      id: `node-v-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      x: viewportCenterX,
      y: viewportCenterY,
    };
    pushHistory([...nodes, newNode]);
    setSelectedNodeIds([newNode.id]);
    toast.success(`Menambahkan ${virtual.label_utama}`);
  };

  // Fit canvas view to screen without manual zooming
  const handleFitToScreen = useCallback((targetNodes: DenahElementNode[] = nodes) => {
    const container = canvasRef.current;
    if (!container) return;
    const containerW = container.clientWidth;
    const containerH = container.clientHeight;
    if (containerW <= 0 || containerH <= 0) return;

    if (targetNodes.length === 0) {
      setScale(1);
      setPanOffset({ x: 40, y: 40 });
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of targetNodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (n.width || 100));
      maxY = Math.max(maxY, n.y + (n.height || 60));
    }

    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(160, maxY - minY);
    const padding = 40;
    const availW = Math.max(100, containerW - padding * 2);
    const availH = Math.max(100, containerH - padding * 2);

    const fitScale = Math.min(availW / contentW, availH / contentH);
    const clampedScale = Math.max(0.4, Math.min(1.25, Math.round(fitScale * 100) / 100));

    let offsetX = Math.round((containerW - contentW * clampedScale) / 2 - minX * clampedScale);
    let offsetY = Math.round((containerH - contentH * clampedScale) / 2 - minY * clampedScale);

    // Jika kanvas memiliki peta/gambar latar, cegah area kosong (void) di sisi kiri/atas/kanan/bawah
    if (mapGuideConfig.enabled || hasActiveImageGuide) {
      const scaledCanvasW = (denah.canvas_width || 2400) * clampedScale;
      const scaledCanvasH = (denah.canvas_height || 1600) * clampedScale;
      if (scaledCanvasW >= containerW) {
        offsetX = Math.max(Math.round(containerW - scaledCanvasW), Math.min(0, offsetX));
      } else {
        offsetX = Math.round((containerW - scaledCanvasW) / 2);
      }
      if (scaledCanvasH >= containerH) {
        offsetY = Math.max(Math.round(containerH - scaledCanvasH), Math.min(0, offsetY));
      } else {
        offsetY = Math.round((containerH - scaledCanvasH) / 2);
      }
    }

    setScale(clampedScale);
    setPanOffset({ x: offsetX, y: offsetY });
    container.scrollLeft = 0;
    container.scrollTop = 0;
  }, [nodes, mapGuideConfig.enabled, hasActiveImageGuide, denah.canvas_width, denah.canvas_height]);

  // Auto-fit on initial render when nodes exist
  useEffect(() => {
    if (initialNodes.length > 0) {
      const timer = setTimeout(() => handleFitToScreen(initialNodes), 150);
      return () => clearTimeout(timer);
    }
  }, []);

  // Auto-generate layout
  const handleAutoGenerateLayout = () => {
    const generated = generateAutoFloorplan(unassignedRooms);
    pushHistory(generated);
    setTimeout(() => handleFitToScreen(generated), 50);
    toast.success(`Berhasil menyusun tata letak otomatis (${generated.length} elemen)`);
  };

  // Node transformations with stable memoized callbacks (zero re-render churn)
  const handleRotateNode = useCallback(
    (id: string) => {
      setNodes((current) => {
        const updated = current.map((n) =>
          n.id === id ? { ...n, rotation: (n.rotation + 90) % 360 } : n
        );
        pushHistory(updated);
        return updated;
      });
    },
    [pushHistory]
  );

  const handleFlipH = useCallback(
    (id: string) => {
      setNodes((current) => {
        const updated = current.map((n) => (n.id === id ? { ...n, flip_h: !n.flip_h } : n));
        pushHistory(updated);
        return updated;
      });
    },
    [pushHistory]
  );

  const handleFlipV = useCallback(
    (id: string) => {
      setNodes((current) => {
        const updated = current.map((n) => (n.id === id ? { ...n, flip_v: !n.flip_v } : n));
        pushHistory(updated);
        return updated;
      });
    },
    [pushHistory]
  );

  // Multi-selection & batch drag engine
  const {
    selectedNodeIds,
    setSelectedNodeIds,
    marqueeBox,
    currentSize,
    handleSelectNode,
    handleStartDrag,
    handleStartResize,
    handleCanvasMouseDown,
    handleBatchRotate,
    handleBatchToggleTextUpright,
    handleBatchFlipH,
    handleBatchDelete,
    handleSelectAll,
    handleBatchResizeStep,
    handleBatchSetSize,
  } = useDenahInteraction({
    nodes,
    setNodes,
    pushHistory,
    scale,
    panOffset,
    canvasRef,
    isReadOnly,
  });

  const handleToggleTextUpright = useCallback(
    (id: string) => {
      setNodes((current) => {
        const updated = current.map((n) =>
          n.id === id ? { ...n, kunci_teks_tegak: n.kunci_teks_tegak === false ? true : false } : n
        );
        pushHistory(updated);
        return updated;
      });
    },
    [pushHistory]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      setNodes((current) => {
        const updated = current.filter((n) => n.id !== nodeId);
        pushHistory(updated);
        return updated;
      });
      setSelectedNodeIds((prev) => prev.filter((id) => id !== nodeId));
    },
    [pushHistory, setSelectedNodeIds]
  );

  // Hitung sebaran tingkat kelas pada kanvas denah
  const tingkatCounts = useMemo(() => {
    const counts: Record<number, number> = { 10: 0, 11: 0, 12: 0, 13: 0 };
    nodes.forEach((n) => {
      const t = n.tingkat || detectNodeTingkat(n);
      if (t && counts[t] !== undefined) counts[t]++;
    });
    return counts;
  }, [nodes]);

  const hasAnyTingkat = tingkatCounts[10] > 0 || tingkatCounts[11] > 0 || tingkatCounts[12] > 0;

  const handleSelectTingkatBatch = useCallback(
    (tingkat: number) => {
      const matchingIds = nodes
        .filter((n) => (n.tingkat || detectNodeTingkat(n)) === tingkat)
        .map((n) => n.id);
      if (matchingIds.length > 0) {
        setSelectedNodeIds(matchingIds);
        toast.success(
          `Memilih ${matchingIds.length} ruangan Tingkat ${
            tingkat === 10 ? 'X' : tingkat === 11 ? 'XI' : tingkat === 12 ? 'XII' : tingkat
          }`
        );
      }
    },
    [nodes, setSelectedNodeIds]
  );

  const handleSaveDenah = async () => {
    setIsSaving(true);
    try {
      const cleanNodes = nodes.filter(
        (n) => n.id !== '__MAP_GUIDE_CONFIG__' && n.id !== '__IMAGE_GUIDE_CONFIG__'
      );
      const mapMetaNode: DenahElementNode = {
        id: '__MAP_GUIDE_CONFIG__',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        rotation: 0,
        label_utama: '__MAP_GUIDE__',
        kategori_ruang: 'LAINNYA',
        catatan: JSON.stringify(mapGuideConfig),
      };
      const imageMetaNode: DenahElementNode = {
        id: '__IMAGE_GUIDE_CONFIG__',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        rotation: 0,
        label_utama: '__IMAGE_GUIDE__',
        kategori_ruang: 'LAINNYA',
        catatan: JSON.stringify(imageGuideConfig),
      };

      const payload = [...cleanNodes, mapMetaNode, imageMetaNode];

      const saved = await updateDenah(denah.id, {
        elements: payload,
      });

      try {
        localStorage.setItem(`absenta_denah_map_${denah.id}`, JSON.stringify(mapGuideConfig));
        localStorage.setItem(`absenta_denah_image_${denah.id}`, JSON.stringify(imageGuideConfig));
      } catch (_) {}

      toast.success('Denah spasial, peta satelit & gambar latar berhasil disimpan!');
      if (onSaveSuccess) onSaveSuccess(saved);
    } catch (err: any) {
      toast.error(err.message || 'Gagal menyimpan denah');
    } finally {
      setIsSaving(false);
    }
  };

  // Memoized lookups for O(1) checks during 60FPS dragging
  const placedKelasIds = useMemo(() => {
    return new Set(nodes.filter((n) => n.kelas_id).map((n) => n.kelas_id as string));
  }, [nodes]);

  const selectedNodeIdsSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  const handleMapChange = useCallback(
    (updated: Partial<DenahMapGuideConfig>) => {
      setMapGuideConfig((prev) => {
        const next = { ...prev, ...updated };
        try {
          localStorage.setItem(`absenta_denah_map_${denah.id}`, JSON.stringify(next));
        } catch (_) {}
        return next;
      });
    },
    [denah.id]
  );

  // Deteksi pencocokan ruang yang di-highlight dari kartu sesi siswa
  const isRoomHighlighted = useCallback(
    (node: DenahElementNode, code?: string | null): boolean => {
      if (!code) return false;
      const clean = (str?: string | null) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const target = clean(code);
      if (!target) return false;

      const nodeMain = clean(node.label_utama);
      const nodeSub = clean(node.label_sub);
      const nodeCat = clean(node.catatan);

      // Prioritas 1: Pencocokan persis (Exact Match)
      if (nodeMain === target || nodeCat === target) return true;

      // Normalisasi kode R.01 vs R.1 (e.g. r01 -> r1)
      const norm = (s: string) => s.replace(/^r0*/, 'r');
      if (norm(nodeMain) === norm(target)) return true;

      // Pencocokan label sub (misal nama kelas)
      if (nodeSub && (nodeSub === target || norm(nodeSub) === norm(target))) return true;

      return false;
    },
    []
  );

  const highlightedNodeId = useMemo(() => {
    if (!highlightRoomCode || nodes.length === 0) return null;
    const target = nodes.find((n) => isRoomHighlighted(n, highlightRoomCode));
    return target ? target.id : null;
  }, [highlightRoomCode, nodes, isRoomHighlighted]);

  // Jika highlightRoomCode diberikan tetapi belum ada di nodes denah, tambahkan dinamis agar selalu tampil & berdenyut
  useEffect(() => {
    if (!highlightRoomCode) return;
    const exists = nodes.some((n) => isRoomHighlighted(n, highlightRoomCode));
    if (!exists) {
      const newNode: DenahElementNode = {
        id: `node-highlight-${Date.now()}`,
        x: 180,
        y: 60,
        width: 110,
        height: 65,
        rotation: 0,
        label_utama: highlightRoomCode,
        label_sub: 'Ruang Ujian Anda',
        kategori_ruang: 'RUANG_UJIAN',
        catatan: `Ruang Ujian Terplot ${highlightRoomCode}`,
      };
      setNodes((prev) => [newNode, ...prev]);
    }
  }, [highlightRoomCode, nodes, isRoomHighlighted]);

  // Otomatis pusatkan kamera (panOffset) ke ruangan yang di-highlight saat modal dibuka
  useEffect(() => {
    if (!highlightRoomCode || nodes.length === 0) return;
    const target = nodes.find((n) => isRoomHighlighted(n, highlightRoomCode));
    if (target) {
      setSelectedNodeIds([target.id]);
      if (canvasRef.current) {
        const w = canvasRef.current.clientWidth || 800;
        const h = canvasRef.current.clientHeight || 600;
        const targetCenterX = target.x + target.width / 2;
        const targetCenterY = target.y + target.height / 2;
        setPanOffset({
          x: Math.round(w / 2 - targetCenterX * scale),
          y: Math.round(h / 2 - targetCenterY * scale),
        });
      }
    }
  }, [highlightRoomCode, nodes, scale, isRoomHighlighted, setSelectedNodeIds]);

  const highlightedNode = useMemo(() => {
    if (!highlightRoomCode || nodes.length === 0) return null;
    return nodes.find((n) => isRoomHighlighted(n, highlightRoomCode)) || null;
  }, [highlightRoomCode, nodes, isRoomHighlighted]);

  const activeFocusNode = useMemo(() => {
    if (highlightedNode) return highlightedNode;
    if (selectedNodeIds.length === 1) {
      return nodes.find((n) => n.id === selectedNodeIds[0]) || null;
    }
    return null;
  }, [highlightedNode, selectedNodeIds, nodes]);

  const handleCenterToRoom = useCallback(() => {
    const target = activeFocusNode || highlightedNode;
    if (!target) {
      toast('Pilih ruangan terlebih dahulu', { icon: '📍' });
      return;
    }
    if (canvasRef.current) {
      const w = canvasRef.current.clientWidth || 800;
      const h = canvasRef.current.clientHeight || 600;
      const targetCenterX = target.x + target.width / 2;
      const targetCenterY = target.y + target.height / 2;
      setPanOffset({
        x: Math.round(w / 2 - targetCenterX * scale),
        y: Math.round(h / 2 - targetCenterY * scale),
      });
      setSelectedNodeIds([target.id]);
      toast.success(`Peta dipusatkan ke ${target.label_utama}`, { duration: 1500 });
    }
  }, [activeFocusNode, highlightedNode, scale, setSelectedNodeIds]);

  // Touch Gesture Engine: Mobile Pan & Pinch-to-Zoom
  const touchStartRef = useRef<{
    startX: number;
    startY: number;
    initialPanX: number;
    initialPanY: number;
    initialDistance?: number;
    initialScale?: number;
  } | null>(null);

  const handleCanvasTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input')) {
        return;
      }

      if (e.touches.length === 1) {
        touchStartRef.current = {
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          initialPanX: panOffset.x,
          initialPanY: panOffset.y,
        };
      } else if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        touchStartRef.current = {
          startX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
          startY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
          initialPanX: panOffset.x,
          initialPanY: panOffset.y,
          initialDistance: dist,
          initialScale: scale,
        };
      }
    },
    [panOffset, scale]
  );

  const handleCanvasTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!touchStartRef.current) return;

      if (e.touches.length === 1 && !touchStartRef.current.initialDistance) {
        const dx = e.touches[0].clientX - touchStartRef.current.startX;
        const dy = e.touches[0].clientY - touchStartRef.current.startY;
        setPanOffset({
          x: Math.round(touchStartRef.current.initialPanX + dx),
          y: Math.round(touchStartRef.current.initialPanY + dy),
        });
      } else if (
        e.touches.length === 2 &&
        touchStartRef.current.initialDistance &&
        touchStartRef.current.initialScale
      ) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const factor = dist / touchStartRef.current.initialDistance;
        const nextScale = Math.min(
          1.8,
          Math.max(0.4, Number((touchStartRef.current.initialScale * factor).toFixed(2)))
        );
        setScale(nextScale);
      }
    },
    []
  );

  const handleCanvasTouchEnd = useCallback(() => {
    touchStartRef.current = null;
  }, []);

  return (
    <div
      className={`flex flex-col h-full min-h-[360px] sm:min-h-[600px] flex-1 w-full rounded-none sm:rounded-2xl overflow-hidden shadow-xl select-none transition-colors border ${
        isLightMode
          ? 'bg-slate-100 border-slate-300'
          : 'bg-slate-900 border-slate-700/80'
      }`}
    >
      {/* Top Toolbar Component */}
      <InteractiveDenahCanvasToolbar
        denah={denah}
        isLightMode={isLightMode}
        onToggleLightMode={() => setIsLightMode((prev) => !prev)}
        scale={scale}
        onZoomIn={() => setScale((s) => Math.min(1.8, Number((s + 0.1).toFixed(1))))}
        onZoomOut={() => setScale((s) => Math.max(0.4, Number((s - 0.1).toFixed(1))))}
        onResetZoom={() => {
          setScale(1);
          setPanOffset({ x: 40, y: 40 });
        }}
        onSetZoomScale={(val) => setScale(val)}
        onFitToScreen={() => handleFitToScreen()}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={historyIdx > 0}
        canRedo={historyIdx < history.length - 1}
        onAutoLayout={handleAutoGenerateLayout}
        isMapGuideOpen={isMapGuideOpen}
        onToggleMapGuide={() => {
          setIsMapGuideOpen((prev) => {
            const next = !prev;
            if (next) {
              setMapGuideConfig((c) => ({ ...c, enabled: true }));
              // Matikan mode gambar jika pengguna secara eksplisit mengaktifkan panduan satelit
              setImageGuideConfig((c) => (c.enabled ? { ...c, enabled: false } : c));
              setIsImageGuideOpen(false);
              setIsBoxTransparent(true);
            }
            return next;
          });
        }}
        isImageGuideOpen={isImageGuideOpen}
        onToggleImageGuide={() => {
          setIsImageGuideOpen((prev) => {
            const next = !prev;
            if (next) {
              setImageGuideConfig((c) => ({ ...c, enabled: true }));
              // Matikan peta satelit agar tidak tumpang tindih dengan kanvas gambar
              setMapGuideConfig((c) => (c.enabled ? { ...c, enabled: false } : c));
              setIsMapGuideOpen(false);
              setIsBoxTransparent(true);
            }
            return next;
          });
        }}
        imageGuideActive={imageGuideConfig.enabled && Boolean(imageGuideConfig.url)}
        isBoxTransparent={effectiveBoxTransparent}
        onToggleBoxTransparent={() => setIsBoxTransparent((prev) => !prev)}
        onOpenPrint={() => setIsPrintModalOpen(true)}
        onOpenConfig={() => setIsConfigModalOpen(true)}
        onSave={handleSaveDenah}
        isSaving={isSaving}
        isReadOnly={isReadOnly}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => {
          if (!isReadOnly && typeof window !== 'undefined' && window.innerWidth < 640) {
            setIsMobileDrawerOpen((prev) => !prev);
          } else {
            setIsSidebarOpen((prev) => !prev);
          }
        }}
        denahList={denahList}
        onSelectDenah={onSelectDenah}
        onCreateNewDenah={onCreateNewDenah}
        onCloneDenah={onCloneDenah}
        onTogglePublish={onTogglePublish}
        onClose={onClose}
      />

      {/* Main Studio Body: Palette Sidebar / ReadOnly Directory + Canvas Surface */}
      <div className="flex-1 flex overflow-hidden relative">
        {!isReadOnly ? (
          <div className="hidden sm:block">
            <DenahPaletteSidebar
              unassignedRooms={unassignedRooms}
              placedKelasIds={placedKelasIds}
              onAddRoomNode={handleAddRoomNode}
              onAddVirtualNode={handleAddVirtualNode}
              isLightMode={isLightMode}
              isCollapsed={!isSidebarOpen}
              onToggleCollapse={() => setIsSidebarOpen((prev) => !prev)}
            />
          </div>
        ) : (
          isSidebarOpen && (
            <aside
              className={`absolute sm:static left-0 top-0 bottom-0 w-64 sm:w-72 shrink-0 border-r flex flex-col z-30 shadow-2xl sm:shadow-none transition-colors ${
                isLightMode
                  ? 'bg-white border-slate-200 text-slate-800'
                  : 'bg-slate-900 border-slate-800 text-slate-100'
              }`}
            >
              {/* Header Direktori Ruangan Publik */}
              <div className="p-3.5 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider">
                        Direktori Ruangan
                      </h3>
                      <p className="text-[10px] text-slate-400">
                        Klik ruang untuk fokus lokasi di peta
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {nodes.length} Ruang
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsSidebarOpen(false)}
                      title="Tutup Direktori Ruangan"
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={dirSearch}
                    onChange={(e) => setDirSearch(e.target.value)}
                    placeholder="Cari R.01, X AKL, TKJ..."
                    className={`w-full pl-8 pr-3 py-1.5 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                      isLightMode
                        ? 'bg-slate-50 border-slate-200 text-slate-800'
                        : 'bg-slate-800 border-slate-700 text-slate-100'
                    }`}
                  />
                </div>

                {/* Filter Tingkat Pills */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
                  {(['ALL', 10, 11, 12] as const).map((tk) => {
                    const active = dirTingkatFilter === tk;
                    return (
                      <button
                        key={String(tk)}
                        type="button"
                        onClick={() => setDirTingkatFilter(tk)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer shrink-0 ${
                          active
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : isLightMode
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                        }`}
                      >
                        {tk === 'ALL' ? 'Semua' : `Kelas ${tk === 10 ? 'X' : tk === 11 ? 'XI' : 'XII'}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable List of Rooms */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {nodes
                  .filter((n) => {
                    const nodeTk = n.tingkat || detectNodeTingkat(n);
                    if (dirTingkatFilter !== 'ALL' && nodeTk !== dirTingkatFilter) return false;
                    if (!dirSearch.trim()) return true;
                    const q = dirSearch.toLowerCase();
                    return (
                      (n.label_utama || '').toLowerCase().includes(q) ||
                      (n.label_sub || '').toLowerCase().includes(q) ||
                      (n.catatan || '').toLowerCase().includes(q)
                    );
                  })
                  .sort((a, b) =>
                    (a.label_utama || '').localeCompare(b.label_utama || '', undefined, {
                      numeric: true,
                    })
                  )
                  .map((room) => {
                    const isSelected = selectedNodeIdsSet.has(room.id);
                    const nodeTk = room.tingkat || detectNodeTingkat(room);
                    const badgeStyle =
                      nodeTk === 10
                        ? 'bg-sky-50 text-sky-700 border-sky-200'
                        : nodeTk === 11
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : nodeTk === 12
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200';

                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => {
                          setSelectedNodeIds([room.id]);
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            setIsSidebarOpen(false);
                          }
                          if (canvasRef.current) {
                            const w = canvasRef.current.clientWidth || 800;
                            const h = canvasRef.current.clientHeight || 600;
                            const targetScale = Math.max(scale, 0.85);
                            setScale(targetScale);
                            setPanOffset({
                              x: Math.round(w / 2 - (room.x + (room.width || 100) / 2) * targetScale),
                              y: Math.round(h / 2 - (room.y + (room.height || 60) / 2) * targetScale),
                            });
                          }
                        }}
                        className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500 shadow-xs'
                            : isLightMode
                            ? 'bg-white hover:bg-slate-50 border-slate-200/80'
                            : 'bg-slate-800/70 hover:bg-slate-800 border-slate-700/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-xs text-slate-900 dark:text-white">
                              {room.label_utama}
                            </span>
                            {nodeTk && (
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${badgeStyle}`}
                              >
                                Tk. {nodeTk === 10 ? 'X' : nodeTk === 11 ? 'XI' : 'XII'}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {room.label_sub || room.catatan || 'Ruang Akademik'}
                          </p>
                        </div>
                        <Navigation
                          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                            isSelected
                              ? 'text-emerald-600 scale-110'
                              : 'text-slate-300 group-hover:text-emerald-500'
                          }`}
                        />
                      </button>
                    );
                  })}
              </div>
            </aside>
          )
        )}

        {/* Canvas Surface with Infinite Grid & Touch Pan/Pinch */}
        <div
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          onTouchStart={handleCanvasTouchStart}
          onTouchMove={handleCanvasTouchMove}
          onTouchEnd={handleCanvasTouchEnd}
          onTouchCancel={handleCanvasTouchEnd}
          className={`flex-1 overflow-auto relative transition-colors ${
            isLightMode ? 'bg-slate-100/90' : 'bg-slate-950'
          }`}
          style={{
            touchAction: 'none',
            backgroundImage: isLightMode
              ? `radial-gradient(rgba(100, 116, 139, 0.25) 1px, transparent 1px)`
              : `radial-gradient(rgba(255, 255, 255, 0.12) 1px, transparent 1px)`,
            backgroundSize: `${20 * scale}px ${20 * scale}px`,
          }}
        >
          {/* Scalable Container with Hardware Accelerated Layer */}
          <div
            style={{
              transform: `scale(${scale}) translateZ(0)`,
              transformOrigin: 'top left',
              width: `${denah.canvas_width || 2400}px`,
              height: `${denah.canvas_height || 1600}px`,
              position: 'relative',
              left: `${panOffset.x}px`,
              top: `${panOffset.y}px`,
            }}
            className={`rounded-xl border border-dashed transition-colors ${
              isLightMode
                ? 'bg-white/70 border-slate-300 shadow-sm'
                : 'bg-slate-900/40 border-slate-700/60'
            }`}
          >
            {/* Realtime Satellite/Map Guide Layer (Hanya render jika gambar kustom tidak aktif; terkunci penuh di mode readOnly) */}
            {mapGuideConfig.enabled && !hasActiveImageGuide && (
              <DenahMapGuideLayer
                config={isReadOnly ? { ...mapGuideConfig, is_locked: true } : mapGuideConfig}
                width={denah.canvas_width || 2400}
                height={denah.canvas_height || 1600}
                onMapChange={isReadOnly ? () => {} : handleMapChange}
              />
            )}

            {/* Realtime Blueprint Image Guide Layer (Terkunci penuh di mode readOnly agar tidak tergeser saat pan/drag) */}
            {hasActiveImageGuide && (
              <DenahImageGuideLayer
                config={isReadOnly ? { ...imageGuideConfig, is_locked: true } : imageGuideConfig}
                width={denah.canvas_width || 2400}
                height={denah.canvas_height || 1600}
                canvasScale={scale}
                onImageChange={
                  isReadOnly
                    ? undefined
                    : (updated) => {
                        setImageGuideConfig((prev) => {
                          const next = { ...prev, ...updated };
                          try {
                            localStorage.setItem(`absenta_denah_image_${denah.id}`, JSON.stringify(next));
                          } catch (_) {}
                          return next;
                        });
                      }
                }
              />
            )}

            {/* Subtle Floating Empty State (Non-intrusive) */}
            {nodes.length === 0 && (
              <div
                style={{ left: '50%', top: '40px', transform: 'translateX(-50%)' }}
                className="absolute z-20 flex items-center gap-2.5 px-4 py-2 rounded-full bg-slate-900/85 text-white backdrop-blur-md shadow-lg border border-slate-700/60 text-xs select-none pointer-events-auto"
              >
                <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse shrink-0" />
                <span className="text-slate-300">
                  Kanvas denah kosong. Pilih ruang dari panel kiri, atau
                </span>
                <button
                  type="button"
                  onClick={handleAutoGenerateLayout}
                  className="font-bold text-indigo-300 hover:text-white underline cursor-pointer"
                >
                  Susun Otomatis ({unassignedRooms.length > 0 ? `${unassignedRooms.length} Ruangan` : 'Template'})
                </button>
              </div>
            )}

            {nodes.map((node) => (
              <DenahNodeCard
                key={node.id}
                node={node}
                isSelected={selectedNodeIdsSet.has(node.id)}
                isHighlighted={highlightedNodeId === node.id}
                highlightLabel={highlightLabel}
                isTransparent={effectiveBoxTransparent}
                boxOpacity={effectiveBoxTransparent ? boxOpacity : 1.0}
                onSelect={handleSelectNode}
                onRotate={handleRotateNode}
                onToggleTextUpright={handleToggleTextUpright}
                onFlipH={handleFlipH}
                onFlipV={handleFlipV}
                onDelete={handleDeleteNode}
                onStartDrag={handleStartDrag}
                onStartResize={handleStartResize}
                isReadOnly={isReadOnly}
              />
            ))}

            {/* Marquee Area Selection Rectangle */}
            {marqueeBox && (
              <div
                style={{
                  position: 'absolute',
                  left: `${marqueeBox.x}px`,
                  top: `${marqueeBox.y}px`,
                  width: `${marqueeBox.width}px`,
                  height: `${marqueeBox.height}px`,
                  pointerEvents: 'none',
                }}
                className="border-2 border-dashed border-blue-500 bg-blue-500/20 rounded-xl z-50 pointer-events-none"
              />
            )}
          </div>
        </div>

        {/* Floating Map Guide Control HUD */}
        {isMapGuideOpen && (
          <DenahMapGuideFloatingBar
            config={mapGuideConfig}
            onUpdateConfig={(updated) => {
              setMapGuideConfig((prev) => {
                const next = { ...prev, ...updated };
                try {
                  localStorage.setItem(`absenta_denah_map_${denah.id}`, JSON.stringify(next));
                } catch (_) {}
                return next;
              });
            }}
            boxOpacity={boxOpacity}
            onUpdateBoxOpacity={(op) => {
              setBoxOpacity(op);
              setIsBoxTransparent(op < 0.95);
            }}
            onClose={() => {
              setIsMapGuideOpen(false);
              setMapGuideConfig((prev) => ({ ...prev, enabled: false }));
            }}
            isLightMode={isLightMode}
          />
        )}

        {/* Floating Blueprint Image Guide Control HUD */}
        {isImageGuideOpen && (
          <DenahImageGuideFloatingBar
            config={imageGuideConfig}
            onUpdateConfig={(updated) => {
              setImageGuideConfig((prev) => {
                const next = { ...prev, ...updated };
                try {
                  localStorage.setItem(`absenta_denah_image_${denah.id}`, JSON.stringify(next));
                } catch (_) {}
                if (next.enabled && next.url) {
                  setMapGuideConfig((m) => (m.enabled ? { ...m, enabled: false } : m));
                }
                return next;
              });
            }}
            boxOpacity={boxOpacity}
            onUpdateBoxOpacity={(op) => {
              setBoxOpacity(op);
              setIsBoxTransparent(op < 0.95);
            }}
            onClose={() => {
              setIsImageGuideOpen(false);
              setImageGuideConfig((prev) => ({ ...prev, is_locked: true }));
            }}
            isLightMode={isLightMode}
          />
        )}

        {/* Floating Tingkat Legend & Quick Group Selector (Khusus Editor/Panitia) */}
        {!isReadOnly && hasAnyTingkat && (
          <div className="absolute top-2.5 left-2 sm:left-auto sm:right-3 z-30 max-w-[calc(100vw-24px)] sm:max-w-md flex items-center gap-1.5 p-1 rounded-xl bg-slate-900/90 text-white backdrop-blur-md border border-slate-700/60 shadow-lg text-xs select-none pointer-events-auto overflow-x-auto no-scrollbar">
            <span className="text-[10px] font-bold text-slate-400 px-1 uppercase tracking-wider shrink-0 hidden xs:inline">
              Kelompok:
            </span>
            {[10, 11, 12, 13].map((tk) => {
              const count = tingkatCounts[tk];
              if (count === 0) return null;
              const matchingIds = nodes
                .filter((n) => (n.tingkat || detectNodeTingkat(n)) === tk)
                .map((n) => n.id);
              const isAllSelected =
                matchingIds.length > 0 &&
                selectedNodeIds.length === matchingIds.length &&
                matchingIds.every((id) => selectedNodeIdsSet.has(id));

              const dotColor =
                tk === 10
                  ? 'bg-sky-400'
                  : tk === 11
                  ? 'bg-emerald-400'
                  : tk === 12
                  ? 'bg-amber-400'
                  : 'bg-purple-400';

              const activeBg =
                tk === 10
                  ? 'bg-sky-600 text-white shadow-xs'
                  : tk === 11
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : tk === 12
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-purple-600 text-white shadow-xs';

              return (
                <button
                  key={tk}
                  type="button"
                  onClick={() => handleSelectTingkatBatch(tk)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-black transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap active:scale-95 ${
                    isAllSelected
                      ? `${activeBg}`
                      : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/50'
                  }`}
                  title={`Klik untuk memilih seluruh ${count} ruangan Tingkat ${
                    tk === 10 ? 'X' : tk === 11 ? 'XI' : tk === 12 ? 'XII' : tk
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${isAllSelected ? 'bg-white' : dotColor}`} />
                  <span>Tk. {tk === 10 ? 'X' : tk === 11 ? 'XI' : tk === 12 ? 'XII' : tk}</span>
                  <span className="text-[9px] sm:text-[10px] font-normal opacity-75">({count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Google Maps Grade Vertical Floor Stepper (Penunjuk & Pemilih Lantai Bangunan) */}
        <DenahVerticalFloorStepper
          currentLantai={denah.lantai}
          currentDenahId={denah.id}
          currentGedung={denah.gedung}
          denahList={denahList}
          onSelectDenah={onSelectDenah}
          isLightMode={isLightMode}
        />

        {/* Floating Batch Action Bar for Multiple Selected Rooms */}
        {!isReadOnly && (
          <DenahBatchActionBar
            selectedCount={selectedNodeIds.length}
            totalCount={nodes.length}
            currentSize={currentSize}
            currentStyle={(() => {
              if (selectedNodeIds.length === 0) return undefined;
              const first = nodes.find((item) => item.id === selectedNodeIds[0]);
              return first
                ? {
                    warna_bg: first.warna_bg,
                    warna_border: first.warna_border,
                    warna_teks: first.warna_teks,
                  }
                : undefined;
            })()}
            onRotateAll={handleBatchRotate}
            onToggleTextUprightAll={handleBatchToggleTextUpright}
            allTextUpright={
              selectedNodeIds.length > 0 &&
              selectedNodeIds.every((id) => {
                const n = nodes.find((item) => item.id === id);
                return n ? n.kunci_teks_tegak !== false : true;
              })
            }
            onFlipHAll={handleBatchFlipH}
            onDeleteAll={handleBatchDelete}
            onDeselectAll={() => setSelectedNodeIds([])}
            onSelectAll={handleSelectAll}
            onResizeStep={handleBatchResizeStep}
            onSetSize={handleBatchSetSize}
            onUpdateStyleAll={(style: DenahNodeStyleUpdate) => {
              if (selectedNodeIds.length === 0) return;
              const selectedSet = new Set(selectedNodeIds);
              setNodes((current) => {
                const updated = current.map((n) => {
                  if (!selectedSet.has(n.id)) return n;
                  if (style.reset) {
                    const { warna_bg: _bg, warna_border: _bd, warna_teks: _tx, ...rest } = n;
                    return rest;
                  }
                  return {
                    ...n,
                    ...(style.warna_bg !== undefined ? { warna_bg: style.warna_bg } : {}),
                    ...(style.warna_border !== undefined ? { warna_border: style.warna_border } : {}),
                    ...(style.warna_teks !== undefined ? { warna_teks: style.warna_teks } : {}),
                  };
                });
                pushHistory(updated);
                return updated;
              });
            }}
            onSave={handleSaveDenah}
            isSaving={isSaving}
          />
        )}

        {/* Shopee-Grade Mobile Navigation Sheet & Floating GPS Action Button */}
        {(highlightRoomCode || isReadOnly || activeFocusNode) && (
          <DenahMobileNavigationSheet
            targetNode={activeFocusNode}
            highlightRoomCode={highlightRoomCode}
            highlightLabel={highlightLabel}
            eventName={eventName}
            denahLantai={denah.lantai}
            denahGedung={denah.gedung}
            onCenterRoom={handleCenterToRoom}
            onClose={onClose}
            isLightMode={isLightMode}
          />
        )}

        {/* Floating Mobile Field Action Button (Buka Drawer Katalog Ruang & Template) */}
        {!isReadOnly && (
          <div className="sm:hidden absolute left-3 bottom-24 z-40 flex items-center pointer-events-auto">
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen(true)}
              className="group relative flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-black text-xs shadow-xl border-2 border-white/90 dark:border-slate-800 shadow-indigo-500/40 cursor-pointer active:scale-95"
              title="Buka Katalog Ruang & Fasilitas"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Katalog Ruang</span>
              {unassignedRooms.length - placedKelasIds.size > 0 && (
                <span className="w-5 h-5 rounded-full bg-amber-400 text-amber-950 text-[10px] flex items-center justify-center font-black shrink-0">
                  {unassignedRooms.length - placedKelasIds.size}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Mobile Slide-up Palette Drawer (Mode Lapangan / Field Inspector) */}
        {!isReadOnly && (
          <DenahMobilePaletteDrawer
            isOpen={isMobileDrawerOpen}
            onClose={() => setIsMobileDrawerOpen(false)}
            unassignedRooms={unassignedRooms}
            placedKelasIds={placedKelasIds}
            onAddRoomNode={handleAddRoomNode}
            onAddVirtualNode={handleAddVirtualNode}
            isLightMode={isLightMode}
          />
        )}
      </div>

      {/* Print & PDF Modal */}
      <DenahPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        denah={denah}
        nodes={nodes}
        mapGuideConfig={mapGuideConfig}
        imageGuideConfig={imageGuideConfig}
        isBoxTransparent={effectiveBoxTransparent}
        boxOpacity={effectiveBoxTransparent ? boxOpacity : 1}
      />

      {/* Modal Ekspor & Impor Konfigurasi Denah (JSON) */}
      <DenahConfigModal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        denah={denah}
        nodes={nodes}
        mapGuideConfig={mapGuideConfig}
        imageGuideConfig={imageGuideConfig}
        isReadOnly={isReadOnly}
        onImportConfig={(importedNodes, importedMapConfig, importedImageConfig) => {
          pushHistory(importedNodes);
          if (importedMapConfig) {
            setMapGuideConfig(importedMapConfig);
            setIsMapGuideOpen(importedMapConfig.enabled !== false);
            try {
              localStorage.setItem(`absenta_denah_map_${denah.id}`, JSON.stringify(importedMapConfig));
            } catch (_) {}
          }
          if (importedImageConfig) {
            setImageGuideConfig(importedImageConfig);
            setIsImageGuideOpen(importedImageConfig.enabled !== false && Boolean(importedImageConfig.url));
            try {
              localStorage.setItem(`absenta_denah_image_${denah.id}`, JSON.stringify(importedImageConfig));
            } catch (_) {}
          }
        }}
      />
    </div>
  );
};
