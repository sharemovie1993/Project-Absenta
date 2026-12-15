import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, MapPin, Plus, RefreshCw, Layers, Copy } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal, Button, Input, Label } from '@/components/ui';
import { InteractiveDenahCanvas } from './InteractiveDenahCanvas';
import {
  fetchDenahList,
  createDenah,
  updateDenah,
  cloneDenah,
  deleteDenah,
  spasialQueryKeys,
} from '@/api/spasial.api';
import { useKelasOptions } from '@/hooks/useKelasOptions';
import { useAuthStore } from '@/store/authStore';
import {
  generateClassRoomMappings,
  loadPersistedRoomMappings,
  KelasRoomMapping,
} from '@/components/cbt/jadwal/cbtOrchestratorHelper';
import type { DenahSpasial, TipeDenah } from '@/types/spasial.types';
import type { UnassignedRoomItem } from './DenahPaletteSidebar';

export interface UniversalDenahSpasialViewProps {
  // 1. Context & Scope Injections
  denahId?: string;
  tipe?: TipeDenah;
  eventCbtId?: string;
  highlightRoomCode?: string | null;
  highlightKelasId?: string | null;
  highlightKelasNama?: string | null;
  highlightLabel?: string;
  eventName?: string;
  roomMappings?: KelasRoomMapping[];
  initialDenahList?: DenahSpasial[];

  // 2. Display Modifiers
  isModal?: boolean;       // True jika dirender dalam dialog modal
  hideLayout?: boolean;    // True jika dirender dalam tab role dashboard
  readOnly?: boolean;      // True jika hak akses hanya lihat (Siswa, Pengawas, Kepsek, Orang Tua)

  // 3. Event Callbacks
  onClose?: () => void;
  onSelectRoom?: (roomCode: string) => void;
}

export const DenahSpasialView: React.FC<UniversalDenahSpasialViewProps> = React.memo(({
  denahId,
  tipe,
  eventCbtId,
  highlightRoomCode,
  highlightKelasId,
  highlightKelasNama,
  highlightLabel,
  eventName,
  roomMappings,
  initialDenahList,
  isModal = false,
  hideLayout = false,
  readOnly = false,
  onClose,
  onSelectRoom,
}) => {
  const { user } = useAuthStore();
  const tenantId = (user as any)?.tenant_id || user?.tenantId;

  const queryClient = useQueryClient();
  const [denahList, setDenahList] = useState<DenahSpasial[]>([]);
  const [activeDenah, setActiveDenah] = useState<DenahSpasial | null>(null);
  const [isCloneModalOpen, setIsCloneModalOpen] = useState(false);
  const [cloneSourceId, setCloneSourceId] = useState<string>('');
  const [cloneName, setCloneName] = useState<string>('');
  const [cloneTipe, setCloneTipe] = useState<TipeDenah>('EVENT_RAPOR');
  const [isCloning, setIsCloning] = useState(false);

  // Active classes fallback from master data (hanya dimuat pada mode editor, tidak diperlukan siswa read-only)
  const { rawList: kelasList = [] } = useKelasOptions({ enabled: !readOnly });

  const activeKelasList = useMemo(() => {
    return kelasList.filter(
      (k) =>
        k.is_active !== false &&
        String((k as any).status || '').toUpperCase() !== 'NONAKTIF'
    );
  }, [kelasList]);

  // Convert available rooms to unassigned items for palette/canvas
  const unassignedRooms: UnassignedRoomItem[] = useMemo(() => {
    if (roomMappings && roomMappings.length > 0) {
      return roomMappings
        .filter((m) => Boolean(m.slot_ruang?.trim()))
        .map((m) => ({
          slot_ruang: m.slot_ruang,
          nama_ruang: m.nama_ruang,
          kelas_nama: m.nama_kelas,
          kelas_id: m.kelas_id,
          tingkat: m.tingkat,
        }));
    }

    if (activeKelasList.length > 0) {
      const persisted = loadPersistedRoomMappings(tenantId);
      const mappings = generateClassRoomMappings(activeKelasList);
      return mappings.map((m) => {
        const saved = persisted?.[m.kelas_id];
        return {
          kelas_id: m.kelas_id,
          kelas_nama: m.nama_kelas,
          slot_ruang: saved?.slot_ruang || m.slot_ruang,
          nama_ruang: saved?.nama_ruang || m.nama_ruang,
          tingkat: m.tingkat,
        };
      });
    }

    return [];
  }, [roomMappings, activeKelasList, tenantId]);

  const preferCbtEndpoint = Boolean(readOnly || tipe === 'EVENT_UJIAN');
  const publishedOnly = Boolean(readOnly && tipe !== 'EVENT_UJIAN');

  const {
    data: fetchedDenahList,
    isLoading: queryLoading,
    isError: isDenahError,
    error: denahError,
  } = useQuery({
    queryKey: spasialQueryKeys.list({ preferCbtEndpoint, publishedOnly }),
    queryFn: () => fetchDenahList({ preferCbtEndpoint, published_only: publishedOnly }),
    enabled: !initialDenahList,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const loading = initialDenahList ? false : queryLoading;
  const effectiveDenahList = initialDenahList ?? fetchedDenahList;

  useEffect(() => {
    let cancelled = false;

    const resolveSelection = async () => {
      if (isDenahError) {
        console.warn('Gagal memuat denah spasial, menggunakan fallback lokal:', denahError);
        const fallback: DenahSpasial = {
          id: 'local-denah-fallback',
          nama_denah: eventName ? `Denah ${eventName}` : 'Denah Kampus & Ruang Ujian',
          tipe: highlightRoomCode || eventName ? 'EVENT_UJIAN' : 'MASTER_SARPRAS',
          lantai: 1,
          canvas_width: 2400,
          canvas_height: 1600,
          grid_size: 20,
          elements: [],
          is_active: true,
        };
        if (!cancelled) {
          setDenahList([fallback]);
          setActiveDenah(fallback);
        }
        return;
      }

      if (!effectiveDenahList) return;
      const data = effectiveDenahList;
      if (!cancelled) setDenahList(data);

      let selected: DenahSpasial | null = null;

      if (denahId) {
        selected = data.find((d) => d.id === denahId) || null;
      }

      if (!selected && (highlightKelasId || highlightKelasNama)) {
        const matchNodeInDenah = (d: DenahSpasial) => {
          const els = Array.isArray(d.elements) ? d.elements : [];
          return els.some(
            (el) =>
              (highlightKelasId && el.kelas_id === highlightKelasId) ||
              (highlightKelasNama &&
                (el.label_sub?.toLowerCase().includes(highlightKelasNama.toLowerCase()) ||
                  el.label_utama?.toLowerCase().includes(highlightKelasNama.toLowerCase())))
          );
        };
        const scopedPool = tipe ? data.filter((d) => d.tipe === tipe) : data;
        selected =
          scopedPool.find((d) => (d.tipe === 'EVENT_RAPOR' || !tipe) && matchNodeInDenah(d)) ||
          data.find((d) => d.tipe === 'EVENT_RAPOR' && matchNodeInDenah(d)) ||
          data.find(matchNodeInDenah) ||
          null;
      }

      if (!selected && tipe) {
        selected = data.find((d) => d.tipe === tipe) || null;
      }

      if (!selected) {
        // Otomatis prioritaskan denah event rapor / ujian jika ada, atau master denah
        const preferTipe: TipeDenah =
          tipe || (highlightRoomCode || eventName ? 'EVENT_UJIAN' : 'EVENT_RAPOR');
        selected =
          data.find((d) => d.tipe === preferTipe) ||
          data.find((d) => d.tipe === 'EVENT_RAPOR') ||
          data.find((d) => d.tipe === 'MASTER_SARPRAS') ||
          data.find((d) => d.tipe === 'EVENT_UJIAN') ||
          data[0] ||
          null;
      }

      if (selected) {
        if (!cancelled) setActiveDenah(selected);
      } else if (!readOnly) {
        // Fallback auto-create hanya untuk editor, jangan pernah dijalankan oleh 1400 siswa read-only
        try {
          const fallbackNama = eventName
            ? `Denah ${eventName}`
            : 'Denah Kampus & Ruang Ujian';
          const initial = await createDenah({
            nama_denah: fallbackNama,
            tipe: highlightRoomCode || eventName ? 'EVENT_UJIAN' : 'MASTER_SARPRAS',
            lantai: 1,
            canvas_width: 2400,
            canvas_height: 1600,
            elements: [],
          });
          if (!cancelled) {
            setDenahList([initial]);
            setActiveDenah(initial);
            queryClient.invalidateQueries({ queryKey: spasialQueryKeys.all });
          }
        } catch (err) {
          console.warn('Gagal auto-create denah awal:', err);
        }
      } else if (!cancelled) {
        setActiveDenah(null);
      }
    };

    resolveSelection();
    return () => {
      cancelled = true;
    };
  }, [effectiveDenahList, isDenahError, denahError, denahId, tipe, eventName, highlightRoomCode, highlightKelasId, highlightKelasNama, readOnly, queryClient]);

  const resolvedHighlightRoomCode = useMemo(() => {
    if (highlightRoomCode) return highlightRoomCode;
    if (!activeDenah || (!highlightKelasId && !highlightKelasNama)) return null;
    const els = Array.isArray(activeDenah.elements) ? activeDenah.elements : [];
    const matched = els.find(
      (el) =>
        (highlightKelasId && el.kelas_id === highlightKelasId) ||
        (highlightKelasNama &&
          (el.label_sub?.toLowerCase().includes(highlightKelasNama.toLowerCase()) ||
            el.label_utama?.toLowerCase().includes(highlightKelasNama.toLowerCase())))
    );
    return matched?.label_utama || null;
  }, [highlightRoomCode, activeDenah, highlightKelasId, highlightKelasNama]);

  const resolvedHighlightLabel = useMemo(() => {
    if (highlightLabel) return highlightLabel;
    if (highlightKelasNama) return `Lokasi ${highlightKelasNama}`;
    return undefined;
  }, [highlightLabel, highlightKelasNama]);

  const handleCreateNewDenah = async () => {
    const nama = prompt('Masukkan nama denah baru (misal: Denah Lantai 2 / Gedung B):');
    if (!nama || !nama.trim()) return;

    try {
      const created = await createDenah({
        nama_denah: nama.trim(),
        tipe: tipe || (highlightRoomCode ? 'EVENT_UJIAN' : 'MASTER_SARPRAS'),
        lantai: (denahList.length || 0) + 1,
        elements: [],
      });
      setDenahList((prev) => [created, ...prev]);
      setActiveDenah(created);
      queryClient.invalidateQueries({ queryKey: spasialQueryKeys.all });
      toast.success('Denah baru berhasil dibuat');
    } catch (err: any) {
      toast.error(err.message || 'Gagal membuat denah');
    }
  };

  const handleSaveSuccess = (updated: DenahSpasial) => {
    setDenahList((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    setActiveDenah(updated);
    queryClient.invalidateQueries({ queryKey: spasialQueryKeys.all });
  };

  const handleTogglePublish = async (targetDenah: DenahSpasial) => {
    try {
      const nextPublished = !targetDenah.is_published;
      const updated = await updateDenah(targetDenah.id, { is_published: nextPublished });
      setDenahList((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setActiveDenah(updated);
      queryClient.invalidateQueries({ queryKey: spasialQueryKeys.all });
      toast.success(
        nextPublished
          ? `"${updated.nama_denah}" diaktifkan (tampil di Orang Tua, Siswa, & QR Publik)`
          : `"${updated.nama_denah}" diset ke mode Idle (disembunyikan dari publik)`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengubah status layer denah');
    }
  };

  const handleOpenCloneModal = () => {
    const source = activeDenah || denahList[0];
    if (!source) {
      toast.error('Belum ada denah sumber untuk diduplikat');
      return;
    }
    setCloneSourceId(source.id);
    setCloneName(`${source.nama_denah} (Salinan)`);
    setCloneTipe(tipe || 'EVENT_RAPOR');
    setIsCloneModalOpen(true);
  };

  const handleConfirmClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSourceId) {
      toast.error('Pilih denah sumber terlebih dahulu');
      return;
    }
    if (!cloneName.trim()) {
      toast.error('Nama denah baru wajib diisi');
      return;
    }
    setIsCloning(true);
    try {
      const cloned = await cloneDenah(cloneSourceId, {
        nama_denah: cloneName.trim(),
        tipe: cloneTipe,
      });
      setDenahList((prev) => [cloned, ...prev]);
      setActiveDenah(cloned);
      queryClient.invalidateQueries({ queryKey: spasialQueryKeys.all });
      setIsCloneModalOpen(false);
      toast.success(`Denah "${cloned.nama_denah}" berhasil diduplikat (status: Idle • Draft)`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menduplikat denah');
    } finally {
      setIsCloning(false);
    }
  };

  return (
    <div className={`w-full h-full flex flex-col overflow-hidden min-h-[360px] sm:min-h-[500px] ${hideLayout ? 'p-0' : ''}`}>
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-2" />
          <p className="text-xs font-semibold">Memuat kanvas denah &amp; peta satelit...</p>
        </div>
      ) : activeDenah ? (
        <InteractiveDenahCanvas
          key={activeDenah.id}
          denah={activeDenah}
          unassignedRooms={unassignedRooms}
          denahList={denahList}
          onSelectDenah={setActiveDenah}
          onCreateNewDenah={readOnly ? undefined : handleCreateNewDenah}
          onCloneDenah={readOnly ? undefined : handleOpenCloneModal}
          onTogglePublish={readOnly ? undefined : handleTogglePublish}
          onClose={onClose}
          isReadOnly={readOnly}
          highlightRoomCode={resolvedHighlightRoomCode}
          highlightLabel={resolvedHighlightLabel}
          eventName={eventName}
          onSaveSuccess={handleSaveSuccess}
        />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400">
          <MapPin className="w-10 h-10 text-slate-500 mb-2" />
          <p className="text-sm font-semibold">Belum ada denah yang dipilih</p>
          {!readOnly && (
            <button
              type="button"
              onClick={handleCreateNewDenah}
              className="mt-3 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
            >
              Buat Denah Sekarang
            </button>
          )}
        </div>
      )}

      {/* Modal Duplikat Denah */}
      {isCloneModalOpen && (
        <Modal
          isOpen={isCloneModalOpen}
          onClose={() => !isCloning && setIsCloneModalOpen(false)}
          title="Duplikat Denah dari Denah Lain"
          className="max-w-md"
        >
          <form onSubmit={handleConfirmClone} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="clone-source-select">Denah Sumber</Label>
              <select
                id="clone-source-select"
                value={cloneSourceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCloneSourceId(id);
                  const found = denahList.find((d) => d.id === id);
                  if (found) {
                    setCloneName(`${found.nama_denah} (Salinan)`);
                  }
                }}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
              >
                {denahList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nama_denah} • Lt {d.lantai} ({d.tipe})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="clone-name-input">Nama Denah Baru</Label>
              <Input
                id="clone-name-input"
                value={cloneName}
                onChange={(e) => setCloneName(e.target.value)}
                placeholder="Misal: Denah Pembagian Rapor Lt 1"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="clone-tipe-select">Tujuan / Tipe Denah</Label>
              <select
                id="clone-tipe-select"
                value={cloneTipe}
                onChange={(e) => setCloneTipe(e.target.value as TipeDenah)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
              >
                <option value="EVENT_RAPOR">Event Pembagian Rapor</option>
                <option value="MASTER_SARPRAS">Master Sekolah (Sarpras)</option>
                <option value="EVENT_UJIAN">Event Ujian (CBT)</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCloneModalOpen(false)}
                disabled={isCloning}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isCloning}>
                <Copy className="w-3.5 h-3.5 mr-1.5" />
                {isCloning ? 'Menduplikat...' : 'Duplikat Sekarang'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
});

export default DenahSpasialView;
