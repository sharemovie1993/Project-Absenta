import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  TableIcon,
  CheckCircle2,
  AlertCircle,
  Plus,
  Edit2,
  Trash2,
  Calendar,
  Layers,
  Sparkles,
  Lock,
  Unlock,
  ShieldCheck,
  Clock,
  ChevronDown,
  ChevronRight,
  Eye,
  Check,
  ArrowRight,
  School,
  PowerOff,
} from 'lucide-react';
import { Button, Badge } from '@/components/ui';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import type { CbtEventItem, CbtTpEventsSummary } from '@/types/cbt.types';
import { useKelasOptions, useTahunPelajaranOptions } from '@/components/common';
import { useCbtOperationMode } from '../cbtModeHelper';
import { CbtEventConfigModal } from './CbtEventConfigModal';
import useConfirm from '@/hooks/useConfirm';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';

export interface CbtEventSettingsTableProps {
  onSelectEventForOrchestrator?: (event: CbtEventItem) => void;
  isInsideModal?: boolean;
}

export const CbtEventSettingsTable: React.FC<CbtEventSettingsTableProps> = ({
  onSelectEventForOrchestrator,
  isInsideModal = false,
}) => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { updateActiveEvent } = useCbtOperationMode();
  const { rawList: kelasList = [] } = useKelasOptions();
  const { options: tpOptions = [] } = useTahunPelajaranOptions();

  // Filter kelas aktif saja
  const activeKelasList = useMemo(() => {
    return kelasList.filter(
      (k) => k.is_active !== false && String(k.status || '').toUpperCase() !== 'NONAKTIF'
    );
  }, [kelasList]);

  // Query Data Ringkasan Hierarki Event CBT dari Backend
  const {
    data: eventsData,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: cbtQueryKeys.eventsSummary(),
    queryFn: () => cbtApi.getEventsSummary(),
  });

  const tpSummaries: CbtTpEventsSummary[] = eventsData?.summary || [];
  const activeEvent = eventsData?.active_event || null;

  // State Accordion Group Per Tahun Pelajaran (Default expanded untuk TP yang aktif)
  const [expandedTps, setExpandedTps] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    return initial;
  });

  // Sinkronkan expand TP aktif saat data tiba
  React.useEffect(() => {
    if (tpSummaries.length > 0) {
      setExpandedTps((prev) => {
        const next = { ...prev };
        tpSummaries.forEach((tp) => {
          if (next[tp.tahun_pelajaran_id] === undefined) {
            next[tp.tahun_pelajaran_id] = tp.is_active_tp;
          }
        });
        return next;
      });
    }
  }, [tpSummaries]);

  const toggleTpExpand = (tpId: string) => {
    setExpandedTps((prev) => ({
      ...prev,
      [tpId]: !prev[tpId],
    }));
  };

  // State Modal Tambah / Edit Event
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedEventToEdit, setSelectedEventToEdit] = useState<CbtEventItem | null>(null);
  const [targetTpIdForCreate, setTargetTpIdForCreate] = useState<string | undefined>(undefined);

  // Mutation: Set Active Event
  const setActiveMutation = useMutation({
    mutationFn: (eventId: string) => cbtApi.setActiveEvent(eventId),
    onSuccess: (updatedEvent) => {
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['cbt-bank-soal-for-teacher-duty'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
      updateActiveEvent(updatedEvent);
      toast.success(`Event aktif berhasil diubah ke: ${updatedEvent.nama_event}`);
      onSelectEventForOrchestrator?.(updatedEvent);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah event aktif');
    },
  });

  // Mutation: Close Active Massal Event -> Switch to Mandiri Harian Mode
  const closeActiveMutation = useMutation({
    mutationFn: () => cbtApi.closeActiveEvent(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['cbt-bank-soal-for-teacher-duty'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
      if (res?.active_event) {
        updateActiveEvent(res.active_event);
        onSelectEventForOrchestrator?.(res.active_event);
      }
      toast.success(
        `Event massal ditutup. Sistem kini beroperasi dalam Mode Mandiri Harian (${res?.active_event?.nama_event || 'Ujian Harian'}).`
      );
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menutup event aktif');
    },
  });

  const handleCloseActiveEvent = async () => {
    if (!activeEvent) return;
    const ok = await confirm({
      title: 'Tutup Event Massal & Kembali ke Mode Mandiri?',
      description: `Event "${activeEvent.nama_event}" akan dinonaktifkan dan seluruh bank soal/hasil ujiannya tetap tersimpan aman di arsip. Sistem akan otomatis beralih ke Mode Mandiri Harian (KBM kembali normal & guru mapel bebas membuat bank soal serta jadwal ujian kelas binaannya).`,
      confirmLabel: 'Ya, Tutup Event Massal',
      cancelLabel: 'Batal',
      variant: 'warning',
    });
    if (ok) {
      closeActiveMutation.mutate();
    }
  };

  // Mutation: Delete Event
  const deleteMutation = useMutation({
    mutationFn: (eventId: string) => cbtApi.deleteEvent(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' });
      toast.success('Event CBT berhasil dihapus');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menghapus event CBT');
    },
  });

  const handleCreateNew = (tpId?: string) => {
    setSelectedEventToEdit(null);
    setTargetTpIdForCreate(tpId);
    setIsModalOpen(true);
  };

  const handleEdit = (event: CbtEventItem) => {
    setSelectedEventToEdit(event);
    setTargetTpIdForCreate(event.tahun_pelajaran_id);
    setIsModalOpen(true);
  };

  const handleDelete = (event: CbtEventItem) => {
    if (event.is_active) {
      toast.error('Event ini sedang aktif di Meja Kerja Panitia! Ganti event aktif terlebih dahulu.');
      return;
    }
    if (window.confirm(`Apakah Anda yakin ingin menghapus event "${event.nama_event}"?`)) {
      deleteMutation.mutate(event.id);
    }
  };

  const calculateEstimatedRombel = (targetTingkat?: number[]) => {
    if (!targetTingkat || targetTingkat.length === 0) return activeKelasList.length;
    return activeKelasList.filter((k) => targetTingkat.includes(Number(k.tingkat))).length;
  };

  return (
    <div className="space-y-3 w-full">
      {/* ── Top Toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        {activeEvent ? (
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={cn(
                'px-2.5 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shadow-2xs',
                activeEvent.tipe_pelaksanaan === 'MANDIRI'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-purple-50 dark:bg-purple-950/60 border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-300'
              )}
            >
              {activeEvent.tipe_pelaksanaan === 'MANDIRI' ? (
                <Unlock size={12} className="text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Sparkles size={12} className="text-purple-600 dark:text-purple-400" />
              )}
              <span>
                Aktif: <strong>{activeEvent.nama_event}</strong> ({activeEvent.kode_event})
              </span>
              <span
                className={cn(
                  'ml-1 px-1.5 py-0.2 rounded text-[10px] font-bold',
                  activeEvent.tipe_pelaksanaan === 'MANDIRI'
                    ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200'
                    : 'bg-purple-100 dark:bg-purple-900/70 text-purple-800 dark:text-purple-200'
                )}
              >
                {activeEvent.tipe_pelaksanaan === 'MANDIRI' ? 'Mode Mandiri Harian' : 'Orkestrasi Massal'}
              </span>
            </div>

            {activeEvent.tipe_pelaksanaan !== 'MANDIRI' && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCloseActiveEvent}
                disabled={closeActiveMutation.isPending}
                className="text-xs h-7 px-2.5 font-bold border-amber-300 dark:border-amber-700 bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950 flex items-center gap-1.5 cursor-pointer"
                title="Tutup event massal ini dan kembalikan sistem ke Mode Mandiri Harian (KBM Normal)"
              >
                <PowerOff size={12} />
                <span>
                  {closeActiveMutation.isPending ? 'Menutup...' : 'Tutup Event Massal'}
                </span>
              </Button>
            )}
          </div>
        ) : (
          <div className="text-xs text-slate-500 font-semibold">Daftar Event Ujian CBT</div>
        )}

        <Button
          size="sm"
          onClick={() => handleCreateNew()}
          className="text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <Plus size={14} />
          <span>Tambah Event</span>
        </Button>
      </div>

      {/* ── Hierarchical Grouped Tables ── */}
      {isLoading ? (
        <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
          <Clock className="w-5 h-5 animate-spin text-indigo-600 mx-auto mb-2" />
          Memuat hierarki konfigurasi event CBT...
        </div>
      ) : tpSummaries.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-400">
          Belum ada data Tahun Pelajaran di sistem.
        </div>
      ) : (
        <div className="space-y-4">
          {tpSummaries.map((tpSummary) => {
            const isExpanded = expandedTps[tpSummary.tahun_pelajaran_id] ?? tpSummary.is_active_tp;
            const events = tpSummary.events || [];

            return (
              <div
                key={tpSummary.tahun_pelajaran_id}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
              >
                {/* ── Baris Induk: Tahun Pelajaran ── */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleTpExpand(tpSummary.tahun_pelajaran_id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleTpExpand(tpSummary.tahun_pelajaran_id);
                    }
                  }}
                  className={cn(
                    'w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors border-b',
                    isExpanded
                      ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                      : 'bg-white dark:bg-slate-900 border-transparent hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="p-1 rounded-lg text-slate-400 dark:text-slate-500">
                      {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </span>
                    <Calendar size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      TP {tpSummary.tahun_ajaran}
                    </h4>
                    {tpSummary.is_active_tp && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                        Aktif
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold hidden sm:inline">
                      {events.length} Event
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleCreateNew(tpSummary.tahun_pelajaran_id)}
                      className="h-7 px-2 text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1 font-bold"
                    >
                      <Plus size={12} />
                      <span>Tambah</span>
                    </Button>
                  </div>
                </div>

                {/* ── Sub-Tabel: Event Ujian (Child Rows) ── */}
                {isExpanded && (
                  <div className="overflow-x-auto">
                    {events.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Belum ada sub-pengaturan event ujian untuk tahun pelajaran ini.{' '}
                        <button
                          type="button"
                          onClick={() => handleCreateNew(tpSummary.tahun_pelajaran_id)}
                          className="text-indigo-600 underline font-bold cursor-pointer"
                        >
                          Tambah sekarang
                        </button>
                      </div>
                    ) : (
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-800/30 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                            <th className="text-left px-4 py-2.5 min-w-[200px]">Nama Event</th>
                            <th className="text-center px-3 py-2.5 w-24">Semester</th>
                            <th className="text-left px-3 py-2.5 min-w-[120px]">Tingkat</th>
                            <th className="text-center px-3 py-2.5 w-20">Rombel</th>
                            <th className="text-left px-3 py-2.5 w-28">Keamanan</th>
                            <th className="text-center px-3 py-2.5 w-24">Status</th>
                            <th className="text-center px-4 py-2.5 w-32">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {events.map((event) => {
                            const isCurrentlyActive = event.is_active;
                            const rombelCount = calculateEstimatedRombel(event.target_tingkat);

                            return (
                              <tr
                                key={event.id}
                                className={cn(
                                  'transition-colors',
                                  isCurrentlyActive
                                    ? 'bg-indigo-50/40 dark:bg-indigo-950/20'
                                    : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                                )}
                              >
                                {/* Kolom 1: Nama Event & Kode */}
                                <td className="px-4 py-3">
                                  <div className="space-y-1">
                                    <p
                                      className="font-bold text-slate-900 dark:text-white text-xs"
                                      title={event.keterangan || undefined}
                                    >
                                      {event.nama_event}
                                    </p>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.2 rounded border border-indigo-200/60 dark:border-indigo-800/60 text-[10px]">
                                        {event.kode_event}
                                      </span>
                                      {event.tipe_pelaksanaan === 'MANDIRI' ? (
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                                          KBM Mandiri
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.2 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[10px] font-bold">
                                          Ujian Massal
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* Kolom 2: Semester */}
                                <td className="px-3 py-3 text-center">
                                  <span
                                    className={cn(
                                      'px-2 py-0.5 rounded-md text-[10px] font-bold uppercase',
                                      event.semester === 'GENAP'
                                        ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                        : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                    )}
                                  >
                                    {event.semester}
                                  </span>
                                </td>

                                {/* Kolom 3: Sasaran Tingkat */}
                                <td className="px-3 py-3">
                                  <div className="flex flex-wrap items-center gap-1">
                                    {event.target_tingkat && event.target_tingkat.length > 0 ? (
                                      event.target_tingkat.map((t) => (
                                        <span
                                          key={t}
                                          className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-bold"
                                        >
                                          {t}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-slate-400 text-[10px]">Semua</span>
                                    )}
                                  </div>
                                </td>

                                {/* Kolom 4: Estimasi Rombel */}
                                <td className="px-3 py-3 text-center">
                                  <span className="font-bold text-xs text-slate-800 dark:text-slate-200">
                                    {rombelCount}
                                  </span>
                                </td>

                                {/* Kolom 5: Kebijakan Keamanan */}
                                <td className="px-3 py-3">
                                  <div className="flex flex-col gap-0.5 text-[10px] text-slate-600 dark:text-slate-400">
                                    <span className="flex items-center gap-1">
                                      <Lock size={11} className={event.lock_teacher_scheduling ? 'text-indigo-600' : 'text-slate-400'} />
                                      {event.lock_teacher_scheduling ? 'Kunci' : 'Bebas'}
                                    </span>
                                    {Boolean(event.token_refresh_interval) && !event.tokenless && (
                                      <span className="flex items-center gap-1 text-slate-500">
                                        <Clock size={11} className="text-amber-500" />
                                        {event.token_refresh_interval}m
                                      </span>
                                    )}
                                    {event.tokenless && (
                                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                                        Bebas Token
                                      </span>
                                    )}
                                    {!event.tokenless && event.custom_token && (
                                      <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                                        Token: {event.custom_token}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Kolom 6: Status */}
                                <td className="px-3 py-3 text-center">
                                  {isCurrentlyActive ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                      <Check size={11} />
                                      Aktif
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 text-xs font-semibold">-</span>
                                  )}
                                </td>

                                {/* Kolom 7: Aksi */}
                                <td className="px-4 py-3 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    {!isCurrentlyActive && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setActiveMutation.mutate(event.id)}
                                        disabled={setActiveMutation.isPending}
                                        title="Jadikan event ini aktif di Meja Kerja Panitia"
                                        className="h-7 px-2 text-[10px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900 border-indigo-200 dark:border-indigo-800"
                                      >
                                        <Sparkles size={11} className="mr-1" />
                                        Gunakan
                                      </Button>
                                    )}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleEdit(event)}
                                      title="Edit Konfigurasi Event"
                                      className="h-7 w-7 p-0 text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <Edit2 size={13} />
                                    </Button>
                                    {!isCurrentlyActive && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => handleDelete(event)}
                                        title="Hapus Event"
                                        className="h-7 w-7 p-0 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                      >
                                        <Trash2 size={13} />
                                      </Button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Modal Konfigurasi / Edit Event ── */}
      <CbtEventConfigModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        event={selectedEventToEdit}
        defaultTpId={targetTpIdForCreate}
        tpOptions={tpOptions}
        onSuccess={(saved) => {
          queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' });
          queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' });
          queryClient.invalidateQueries({ queryKey: ['cbt-bank-soal-for-teacher-duty'], exact: false, refetchType: 'all' });
          queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' });
          queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
          if (saved.is_active) {
            updateActiveEvent(saved);
            onSelectEventForOrchestrator?.(saved);
          }
        }}
      />
    </div>
  );
};

export default CbtEventSettingsTable;
