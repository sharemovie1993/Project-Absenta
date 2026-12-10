import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import {
  applySlotRemap,
  getSlotRemapContext,
  getSlotRemapPolicy,
  listSlotRemapTargets,
  setSlotRemapPolicy,
  type SlotRemapContextData,
  type SlotRemapField,
  type SlotRemapMode,
  type SlotRemapResult,
  type SlotRemapTargetRow,
} from '@/api/kurikulum/guru-mapel.api';

const SLOT_LABEL = (slot: string | null | undefined) =>
  slot ? `SUM ${String(slot).replace('sumatif_', '')}` : '—';

const DEFAULT_REMAP_REASON = 'Penyesuaian posisi slot sumatif';

const errMsg = (err: unknown, fallback: string) => {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message || e?.message || fallback;
};

interface SlotRemapModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: SlotRemapTargetRow | null;
  tahunPelajaranId: string;
  semesterId: string;
  onApplied?: () => void;
}

type ContextUnit = SlotRemapContextData['units'][number];

export const SlotRemapModal: React.FC<SlotRemapModalProps> = ({
  isOpen,
  onClose,
  target,
  tahunPelajaranId,
  semesterId,
  onApplied,
}) => {
  const [draft, setDraft] = useState<Record<string, SlotRemapField>>({});
  const [applyToSiblings, setApplyToSiblings] = useState(false);
  const [mode, setMode] = useState<SlotRemapMode | null>(null);
  const [reason, setReason] = useState(DEFAULT_REMAP_REASON);
  const [preview, setPreview] = useState<SlotRemapResult | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [draggedUnitId, setDraggedUnitId] = useState<string | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<SlotRemapField | null>(null);

  const scopeParams = useMemo(
    () =>
      target
        ? {
            kelas_id: target.kelas_id,
            mapel_id: target.mapel_id,
            tahun_pelajaran_id: tahunPelajaranId,
            semester_id: semesterId,
          }
        : null,
    [target, tahunPelajaranId, semesterId]
  );

  const { data: ctxRes, isLoading } = useQuery({
    queryKey: ['slot-remap-context', scopeParams],
    queryFn: () => getSlotRemapContext(scopeParams!),
    enabled: isOpen && !!scopeParams,
    staleTime: 0,
  });
  const ctx = ctxRes?.data;

  useEffect(() => {
    if (!ctx) return;
    const initial: Record<string, SlotRemapField> = {};
    for (const u of ctx.units) initial[u.unit_id] = u.slot;
    setDraft(initial);
    setPreview(null);
    setReason(DEFAULT_REMAP_REASON);
    setApplyToSiblings(false);
    setMode(null);
    setDraggedUnitId(null);
    setDragOverSlot(null);
  }, [ctx]);

  // Slot SUM tetap diam (SUM 1..N) sesuai jumlah unit atau max slot aktif (min 4, max 6)
  const slotList = useMemo<SlotRemapField[]>(() => {
    if (!ctx) return ['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4'];
    let maxNum = Math.max(4, ctx.units.length);
    for (const u of ctx.units) {
      const n = Number(String(u.slot).replace('sumatif_', '')) || 0;
      if (n > maxNum) maxNum = n;
    }
    for (const s of Object.values(draft)) {
      const n = Number(String(s).replace('sumatif_', '')) || 0;
      if (n > maxNum) maxNum = n;
    }
    const capped = Math.min(6, maxNum);
    return (ctx.available_slots ?? []).slice(0, capped);
  }, [ctx, draft]);

  // Peta slot tetap -> unit/guru yang menempatinya saat ini di draft
  const slotToUnit = useMemo(() => {
    const map: Partial<Record<SlotRemapField, ContextUnit>> = {};
    if (!ctx) return map;
    for (const u of ctx.units) {
      const s = draft[u.unit_id] || u.slot;
      map[s] = u;
    }
    return map;
  }, [ctx, draft]);

  const hasChange = useMemo(
    () => !!ctx && ctx.units.some((u) => draft[u.unit_id] && draft[u.unit_id] !== u.slot),
    [ctx, draft]
  );

  // Auto-preview dampak setiap kali susunan slot / mode / opsi rombel saudara berubah
  useEffect(() => {
    if (!isOpen || !scopeParams || !ctx?.can_apply || !hasChange || !mode) {
      setPreview(null);
      setIsPreviewing(false);
      return;
    }

    let cancelled = false;
    setIsPreviewing(true);
    const timer = setTimeout(async () => {
      try {
        const assignments = (ctx.units ?? [])?.map((u) => ({
          unit_id: u.unit_id,
          slot: draft[u.unit_id] || u.slot,
        }));
        const res = await applySlotRemap({
          ...scopeParams,
          assignments,
          mode,
          apply_to_siblings: applyToSiblings,
          dry_run: true,
          reason: reason.trim() || DEFAULT_REMAP_REASON,
        });
        if (!cancelled) {
          setPreview(res.data);
        }
      } catch (err) {
        if (!cancelled) {
          setPreview(null);
          toast.error(errMsg(err, 'Gagal menghitung dampak pemetaan.'));
        }
      } finally {
        if (!cancelled) {
          setIsPreviewing(false);
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, scopeParams, ctx, draft, hasChange, mode, applyToSiblings, reason]);

  // Pindahkan guru (unitId) ke targetSlot; jika targetSlot sudah terisi guru lain, otomatis tukar posisi (swap)
  const moveUnitToSlot = (unitId: string, targetSlot: SlotRemapField) => {
    if (!ctx?.can_apply) return;
    setDraft((prev) => {
      const sourceSlot = prev[unitId];
      if (!sourceSlot || sourceSlot === targetSlot) return prev;
      const occupant = ctx.units.find((u) => (prev[u.unit_id] || u.slot) === targetSlot);
      const next = { ...prev, [unitId]: targetSlot };
      if (occupant && occupant.unit_id !== unitId) {
        next[occupant.unit_id] = sourceSlot;
      }
      return next;
    });
  };

  const handleDropOnSlot = (targetSlot: SlotRemapField) => {
    if (draggedUnitId) {
      moveUnitToSlot(draggedUnitId, targetSlot);
    }
    setDraggedUnitId(null);
    setDragOverSlot(null);
  };

  const applyMutation = useMutation({
    mutationFn: () => {
      if (!scopeParams || !ctx || !mode) {
        throw new Error('Pilih mode pemetaan terlebih dahulu.');
      }
      return applySlotRemap({
        ...scopeParams,
        assignments: (ctx.units ?? [])?.map((u) => ({
          unit_id: u.unit_id,
          slot: draft[u.unit_id] || u.slot,
        })),
        mode,
        apply_to_siblings: applyToSiblings,
        dry_run: false,
        reason: reason.trim() || DEFAULT_REMAP_REASON,
      });
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Pemetaan slot diterapkan.');
      onApplied?.();
      onClose();
    },
    onError: (err) => toast.error(errMsg(err, 'Gagal menerapkan pemetaan slot.')),
  });

  const canApply =
    !!ctx?.can_apply && hasChange && !!mode && !isPreviewing && !!preview && !applyMutation.isPending;

  // Rekomendasi mode: jika bukti Classroom menunjukkan guru sudah menginput di slot tujuan barunya,
  // berarti label tertanam salah dan nilai sudah berada di kolom yang benar -> cukup ubah label.
  const recommendRelabelOnly = useMemo(() => {
    const mismatches = ctx?.evidence?.mismatches ?? [];
    if (mismatches.length === 0 || !hasChange) return false;
    return mismatches.every((m) => m.bukti_slot.includes(draft[m.unit_id] || m.label_slot));
  }, [ctx, draft, hasChange]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={target ? `Atur Slot Nilai — ${target.nama_mapel} • ${target.nama_kelas}` : 'Atur Slot Nilai'}
    >
      {isLoading || !ctx ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {ctx.blocked_reason && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{ctx.blocked_reason}</span>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seret (<strong>drag &amp; drop</strong>) kartu guru ke baris slot <strong>SUM</strong> tujuan. Jika slot
              sudah terisi guru lain, posisinya otomatis bertukar dan nilai siswa ikut dipindahkan.
            </p>

            {/* Daftar Slot Tetap (SUM 1..N) dengan Kartu Guru yang Bisa Di-drag */}
            <div className="space-y-2">
              {slotList?.map((slot, slotIdx) => {
                const unit = slotToUnit[slot];
                const isOver = dragOverSlot === slot;
                const isChanged = !!unit && unit.slot !== slot;
                const filled = ctx.filled_per_slot?.[slot] ?? 0;
                const prevSlot = slotIdx > 0 ? slotList[slotIdx - 1] : null;
                const nextSlot = slotIdx < slotList.length - 1 ? slotList[slotIdx + 1] : null;

                return (
                  <div
                    key={slot}
                    onDragOver={(e) => {
                      if (!ctx.can_apply) return;
                      e.preventDefault();
                      if (dragOverSlot !== slot) setDragOverSlot(slot);
                    }}
                    onDragLeave={() => {
                      if (dragOverSlot === slot) setDragOverSlot(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnSlot(slot);
                    }}
                    className={cn(
                      'flex items-center gap-3 p-2.5 rounded-xl border min-w-0 overflow-hidden transition-all',
                      isOver
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 ring-2 ring-indigo-500/20'
                        : isChanged
                          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/30 dark:bg-indigo-950/15'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40'
                    )}
                  >
                    {/* Label Slot Tetap */}
                    <div className="w-20 shrink-0 flex flex-col items-center justify-center py-1.5 px-2 rounded-lg bg-slate-900 text-white dark:bg-slate-800">
                      <span className="text-[11px] font-black tracking-wide">{SLOT_LABEL(slot)}</span>
                      <span className="text-[9.5px] text-slate-300">
                        {filled}/{ctx.total_siswa} nilai
                      </span>
                    </div>

                    {/* Kartu Guru (Draggable) atau Slot Kosong */}
                    {unit ? (
                      <div
                        draggable={ctx.can_apply}
                        onDragStart={(e) => {
                          setDraggedUnitId(unit.unit_id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', unit.unit_id);
                        }}
                        onDragEnd={() => {
                          setDraggedUnitId(null);
                          setDragOverSlot(null);
                        }}
                        className={cn(
                          'flex-1 min-w-0 overflow-hidden flex items-center justify-between gap-2 px-3 py-2 rounded-lg border bg-white dark:bg-slate-900 shadow-2xs select-none transition-opacity',
                          ctx.can_apply ? 'cursor-grab active:cursor-grabbing' : 'opacity-75',
                          draggedUnitId === unit.unit_id
                            ? 'opacity-40 border-dashed border-indigo-400'
                            : 'border-slate-200 dark:border-slate-700'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {ctx.can_apply && <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />}
                          <div className="min-w-0 flex-1">
                            <div
                              title={unit.nama_guru}
                              className="font-bold text-slate-800 dark:text-slate-100 truncate"
                            >
                              {unit.nama_guru}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {unit.nama_unit}
                              {isChanged && (
                                <span className="ml-1.5 font-bold text-indigo-600 dark:text-indigo-400">
                                  (asal: {SLOT_LABEL(unit.slot)})
                                </span>
                              )}
                              {unit.is_shared ? ' • unit bersama jurusan' : ''}
                            </div>
                          </div>
                        </div>

                        {/* Tombol cepat Naik/Turun untuk layar sentuh / HP */}
                        {ctx.can_apply && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={!prevSlot}
                              onClick={() => prevSlot && moveUnitToSlot(unit.unit_id, prevSlot)}
                              title={prevSlot ? `Pindah ke ${SLOT_LABEL(prevSlot)}` : undefined}
                              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!nextSlot}
                              onClick={() => nextSlot && moveUnitToSlot(unit.unit_id, nextSlot)}
                              title={nextSlot ? `Pindah ke ${SLOT_LABEL(nextSlot)}` : undefined}
                              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex-1 min-w-0 flex items-center justify-center py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-400 text-center">
                        Lepas guru di sini untuk memindahkan ke {SLOT_LABEL(slot)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bukti Kepemilikan Nilai (integritas penginput asli) */}
          {(ctx.evidence?.mismatches?.length ?? 0) > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-100 space-y-1">
              <div className="flex items-center gap-1.5 font-black">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Indikasi label slot tidak sama dengan penginput asli
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {ctx.evidence.mismatches?.map((m) => (
                  <li key={m.unit_id}>
                    Tugas Classroom <strong>{m.nama_guru}</strong> berada di{' '}
                    {m.bukti_slot?.map((s) => SLOT_LABEL(s)).join(', ')}, tetapi labelnya sekarang {SLOT_LABEL(m.label_slot)}.
                    Nilai guru ini kemungkinan masih di {m.bukti_slot?.map((s) => SLOT_LABEL(s)).join(', ')}.
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(ctx.evidence?.recent_savers?.length ?? 0) > 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Riwayat simpan nilai kelas ini:{' '}
              {ctx.evidence.recent_savers
                ?.map((s) => `${s.nama} (${s.jumlah_simpan}×, terakhir ${new Date(s.terakhir).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })})`)
                .join(' • ')}
            </p>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={applyToSiblings}
              onChange={(e) => setApplyToSiblings(e.target.checked)}
              disabled={!ctx.can_apply}
            />
            Terapkan juga ke rombel sejurusan &amp; tingkat yang sama (jika susunan gurunya identik)
          </label>

          {/* Pilihan Mode (wajib dipilih eksplisit) */}
          {hasChange && (
            <div className="space-y-1.5">
              <div className="text-xs font-black text-slate-700 dark:text-slate-200">
                Bagaimana perlakuan nilai yang sudah diinput?
              </div>
              {([
                {
                  id: 'RELABEL_ONLY' as SlotRemapMode,
                  title: 'Ubah label saja',
                  desc: 'Nilai tidak dipindah. Pilih jika nilai sudah berada di kolom milik penginput aslinya (kesepakatan awal), hanya labelnya yang salah.',
                },
                {
                  id: 'RELABEL_AND_MOVE' as SlotRemapMode,
                  title: 'Ubah label & pindahkan nilai',
                  desc: 'Nilai ikut dipindah mengikuti label baru. Pilih jika label sudah benar tetapi guru menginput di kolom yang salah.',
                },
              ])?.map((opt) => (
                <label
                  key={opt.id}
                  className={cn(
                    'flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors',
                    mode === opt.id
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  )}
                >
                  <input
                    type="radio"
                    name="slot-remap-mode"
                    checked={mode === opt.id}
                    onChange={() => setMode(opt.id)}
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      {opt.title}
                      {opt.id === 'RELABEL_ONLY' && recommendRelabelOnly && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-black">
                          Disarankan oleh bukti
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          )}

          {/* Status & Pratinjau Otomatis */}
          {!hasChange ? (
            <p className="text-[11px] text-slate-400">
              Geser kartu guru ke slot SUM tujuan untuk mengaktifkan tombol Terapkan.
            </p>
          ) : !mode ? (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Pilih salah satu mode di atas untuk melihat dampak dan mengaktifkan tombol Terapkan.
            </p>
          ) : isPreviewing ? (
            <div className="flex items-center gap-2 text-xs text-indigo-600 dark:text-indigo-400 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Menghitung dampak pemindahan nilai...</span>
            </div>
          ) : preview && !preview.no_change ? (
            <div className="space-y-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/20 p-3">
              <div className="flex items-center gap-1.5 text-xs font-black text-indigo-700 dark:text-indigo-300">
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Dampak pemetaan
              </div>
              <ul className="space-y-1.5">
                {preview.kelas?.map((k) => (
                  <li key={k.kelas_id} className="text-xs text-slate-700 dark:text-slate-200">
                    <span className="font-bold">{k.nama_kelas}</span>
                    {k.via === 'SIBLING' && <span className="text-slate-400"> (rombel saudara)</span>}
                    {k.via === 'SHARED_UNIT' && <span className="text-slate-400"> (terdampak unit bersama)</span>}
                    {': '}
                    {k.moves?.map((m) => `${m.nama_guru} ${SLOT_LABEL(m.from)}→${SLOT_LABEL(m.to)}`).join(', ') ||
                      'tanpa perubahan'}
                    <span className="text-slate-500">
                      {' '}
                      {preview.mode === 'RELABEL_ONLY'
                        ? ' • hanya label diubah, nilai tidak dipindah'
                        : ` • ${k.siswa_nilai_dipindah}/${k.total_siswa} siswa nilainya dipindah${k.classroom_items_dipindah > 0 ? ` • ${k.classroom_items_dipindah} tugas Classroom` : ''}`}
                    </span>
                  </li>
                ))}
              </ul>
              {preview.skipped?.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Dilewati: {preview.skipped?.map((s) => `${s.nama_kelas} (${s.reason})`).join('; ')}
                </p>
              )}
              {preview.warnings?.length > 0 && (
                <ul className="text-[11px] text-amber-700 dark:text-amber-300 list-disc pl-4">
                  {preview.warnings?.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {hasChange && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor="slot-remap-reason">
                Catatan audit (opsional)
              </label>
              <input
                id="slot-remap-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={DEFAULT_REMAP_REASON}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={onClose} className="rounded-xl text-xs font-bold">
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!canApply}
              onClick={() => applyMutation.mutate()}
              className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              {applyMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Terapkan {mode === 'RELABEL_ONLY' ? 'Label' : mode === 'RELABEL_AND_MOVE' ? '& Pindahkan Nilai' : ''}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};

interface SlotRemapPanelProps {
  tahunPelajaranId: string;
  semesterId: string;
  /** Kosongkan untuk Kurikulum/Admin (lihat semua jurusan); Kajur otomatis dibatasi server. */
  jurusanId?: string | null;
  /** Tampilkan saklar hak Kajur (khusus Kurikulum/Admin). */
  showPolicyToggle?: boolean;
}

export const SlotRemapPanel: React.FC<SlotRemapPanelProps> = ({
  tahunPelajaranId,
  semesterId,
  jurusanId,
  showPolicyToggle = false,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SlotRemapTargetRow | null>(null);

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['slot-remap-targets', tahunPelajaranId, semesterId, jurusanId || null],
    queryFn: () =>
      listSlotRemapTargets({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        jurusan_id: jurusanId || null,
      }),
    enabled: !!tahunPelajaranId && !!semesterId,
    staleTime: 30 * 1000,
  });

  const { data: policyRes } = useQuery({
    queryKey: ['slot-remap-policy'],
    queryFn: () => getSlotRemapPolicy(),
    enabled: showPolicyToggle,
    staleTime: 60 * 1000,
  });

  const policyMutation = useMutation({
    mutationFn: (enabled: boolean) => setSlotRemapPolicy(enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slot-remap-policy'] });
      toast.success('Hak Kepala Jurusan diperbarui.');
    },
    onError: (err) => toast.error(errMsg(err, 'Gagal memperbarui hak Kepala Jurusan.')),
  });

  const rows = useMemo(() => {
    const all = data?.data?.rows ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    const out: SlotRemapTargetRow[] = [];
    for (const r of all) {
      const hay = `${r.nama_kelas} ${r.nama_mapel} ${(r.units || [])?.map((u) => u.nama_guru).join(' ')}`.toLowerCase();
      if (hay.includes(q)) out.push(r);
    }
    return out;
  }, [data, search]);

  const handleApplied = () => {
    queryClient.invalidateQueries({ queryKey: ['slot-remap-targets'] });
    queryClient.invalidateQueries({ queryKey: ['slot-remap-context'] });
  };

  return (
    <div className="space-y-3">
      <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Pemetaan Slot Nilai (Team Teaching)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tentukan guru mana mengisi kolom SUM berapa. Nilai yang sudah diinput ikut dipindah otomatis.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari rombel, mapel, atau guru..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="rounded-xl h-8 px-2.5 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
              Muat Ulang
            </Button>
          </div>
        </div>

        {showPolicyToggle && (
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
            <input
              type="checkbox"
              checked={policyRes?.data?.kaprog_slot_remap_enabled ?? true}
              disabled={policyMutation.isPending}
              onChange={(e) => policyMutation.mutate(e.target.checked)}
            />
            Izinkan Kepala Jurusan memetakan slot untuk jurusannya
          </label>
        )}
      </div>

      {isLoading ? (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-rose-200 dark:border-rose-900 p-6 text-center text-xs text-rose-600">
          {errMsg(error, 'Gagal memuat daftar mapel team teaching.')}
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
          Tidak ada mapel team teaching (lebih dari 1 guru) pada periode ini.
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-slate-800/40 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3.5">Rombel</th>
                  <th className="py-2.5 px-3.5">Mapel</th>
                  <th className="py-2.5 px-3.5">Guru &amp; Slot</th>
                  <th className="py-2.5 px-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rows?.map((r) => (
                  <tr key={`${r.kelas_id}-${r.mapel_id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-3.5 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                      {r.nama_kelas}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700 dark:text-slate-200">{r.nama_mapel}</td>
                    <td className="py-2.5 px-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {r.units?.map((u) => (
                          <span
                            key={u.unit_id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]"
                          >
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">{SLOT_LABEL(u.slot)}</span>
                            <span className="text-slate-600 dark:text-slate-300">{u.nama_guru}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelected(r)}
                        className="h-7 px-2.5 rounded-lg text-[11px] font-bold gap-1 cursor-pointer"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        Atur Slot
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SlotRemapModal
        isOpen={!!selected}
        onClose={() => setSelected(null)}
        target={selected}
        tahunPelajaranId={tahunPelajaranId}
        semesterId={semesterId}
        onApplied={handleApplied}
      />
    </div>
  );
};

export default SlotRemapPanel;
