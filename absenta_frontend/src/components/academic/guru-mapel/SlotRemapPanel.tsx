import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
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
  type SlotRemapField,
  type SlotRemapResult,
  type SlotRemapTargetRow,
} from '@/api/kurikulum/guru-mapel.api';

const SLOT_LABEL = (slot: string | null | undefined) =>
  slot ? `SUM ${String(slot).replace('sumatif_', '')}` : '—';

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
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<SlotRemapResult | null>(null);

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
    setReason('');
    setApplyToSiblings(false);
  }, [ctx]);

  const duplicateSlots = useMemo(() => {
    const seen = new Map<string, number>();
    for (const slot of Object.values(draft)) seen.set(slot, (seen.get(slot) || 0) + 1);
    return new Set([...seen.entries()].filter(([, n]) => n > 1)?.map(([s]) => s));
  }, [draft]);

  const hasChange = useMemo(
    () => !!ctx && ctx.units.some((u) => draft[u.unit_id] && draft[u.unit_id] !== u.slot),
    [ctx, draft]
  );

  const buildPayload = (dryRun: boolean) => ({
    ...(scopeParams as NonNullable<typeof scopeParams>),
    assignments: (ctx?.units ?? [])?.map((u) => ({
      unit_id: u.unit_id,
      slot: draft[u.unit_id] || u.slot,
    })),
    apply_to_siblings: applyToSiblings,
    dry_run: dryRun,
    reason: reason.trim(),
  });

  const previewMutation = useMutation({
    mutationFn: () => applySlotRemap(buildPayload(true)),
    onSuccess: (res) => setPreview(res.data),
    onError: (err) => {
      setPreview(null);
      toast.error(errMsg(err, 'Gagal membuat pratinjau.'));
    },
  });

  const applyMutation = useMutation({
    mutationFn: () => applySlotRemap(buildPayload(false)),
    onSuccess: (res) => {
      toast.success(res.message || 'Pemetaan slot diterapkan.');
      onApplied?.();
      onClose();
    },
    onError: (err) => toast.error(errMsg(err, 'Gagal menerapkan pemetaan slot.')),
  });

  const reasonOk = reason.trim().length >= 5;
  const canPreview = !!ctx?.can_apply && hasChange && duplicateSlots.size === 0;
  const canApply = canPreview && !!preview && !preview.no_change && reasonOk;

  const handleSlotChange = (unitId: string, slot: SlotRemapField) => {
    setDraft((prev) => ({ ...prev, [unitId]: slot }));
    setPreview(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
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
              Tentukan kolom sumatif (SUM) untuk tiap guru. Nilai yang sudah diinput guru akan ikut
              dipindah ke kolom baru.
            </p>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {ctx.units?.map((u) => {
                const dup = duplicateSlots.has(draft[u.unit_id]);
                const filled = ctx.filled_per_slot?.[u.slot] ?? 0;
                return (
                  <div key={u.unit_id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{u.nama_guru}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {u.nama_unit} • sekarang {SLOT_LABEL(u.slot)} • {filled}/{ctx.total_siswa} siswa terisi
                        {u.is_shared ? ' • unit bersama jurusan' : ''}
                      </div>
                    </div>
                    <select
                      value={draft[u.unit_id] || u.slot}
                      onChange={(e) => handleSlotChange(u.unit_id, e.target.value as SlotRemapField)}
                      disabled={!ctx.can_apply}
                      className={cn(
                        'h-8 rounded-lg border px-2 text-xs font-bold bg-white dark:bg-slate-900 cursor-pointer',
                        dup
                          ? 'border-rose-400 text-rose-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      )}
                    >
                      {ctx.available_slots?.map((s) => (
                        <option key={s} value={s}>
                          {SLOT_LABEL(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
            {duplicateSlots.size > 0 && (
              <p className="text-[11px] font-semibold text-rose-600">
                Dua guru tidak boleh menempati slot yang sama.
              </p>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={applyToSiblings}
              onChange={(e) => {
                setApplyToSiblings(e.target.checked);
                setPreview(null);
              }}
              disabled={!ctx.can_apply}
            />
            Terapkan juga ke rombel sejurusan &amp; tingkat yang sama (jika susunan gurunya identik)
          </label>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canPreview || previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
              className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              {previewMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              Pratinjau Dampak
            </Button>
          </div>

          {preview && (
            <div className="space-y-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/20 p-3">
              <div className="flex items-center gap-1.5 text-xs font-black text-indigo-700 dark:text-indigo-300">
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Dampak pemetaan
              </div>
              {preview.no_change ? (
                <p className="text-xs text-slate-500">Tidak ada perubahan slot.</p>
              ) : (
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
                        • {k.siswa_nilai_dipindah}/{k.total_siswa} siswa nilainya dipindah
                        {k.classroom_items_dipindah > 0 ? ` • ${k.classroom_items_dipindah} tugas Classroom` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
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
          )}

          {preview && !preview.no_change && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor="slot-remap-reason">
                Alasan pemetaan ulang (wajib, untuk log audit)
              </label>
              <input
                id="slot-remap-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="mis. Urutan sumatif disesuaikan dengan jadwal materi"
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
              disabled={!canApply || applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
              className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              {applyMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Terapkan &amp; Pindahkan Nilai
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
