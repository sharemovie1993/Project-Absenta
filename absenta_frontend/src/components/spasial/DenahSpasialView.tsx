import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, MapPin, Plus, RefreshCw, Layers } from 'lucide-react';
import toast from 'react-hot-toast';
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
    </div>
  );
});

export default DenahSpasialView;
