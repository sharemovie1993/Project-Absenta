import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Lock,
  ShieldCheck,
  Archive,
  Unlock,
  Loader2,
  AlertTriangle,
  MessageCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { raporApi, type ClassPrintReadinessResult, type ReadinessGateItem } from '@/api/rapor.api';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/Button';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import { cn } from '@/lib/utils';

export interface RaporReadinessBannerProps {
  readiness?: ClassPrintReadinessResult | null;
  isLoading?: boolean;
  onRefetch?: () => void;
}

export const RaporReadinessBanner: React.FC<RaporReadinessBannerProps> = React.memo(({
  readiness,
  isLoading = false,
  onRefetch,
}) => {
  const [expanded, setExpanded] = useState(false);
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { isAdmin, isKepalaSekolah, hasCapability } = useCapabilities();
  const [waModal, setWaModal] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    defaultMessage: string;
    defaultRecipientTarget?: string;
    defaultRecipientLabel?: string;
  }>({
    isOpen: false,
    title: '',
    subtitle: '',
    defaultMessage: '',
  });
  const canKurikulumBulkLock =
    isAdmin || isKepalaSekolah || hasCapability('academic.manage.academic');

  const bulkLockMutation = useMutation({
    mutationFn: () =>
      raporApi.bulkLockClassFinalization({
        kelas_id: readiness!.kelas_id,
        tahun_pelajaran_id: readiness!.tahun_pelajaran_id,
        semester_id: readiness!.semester_id,
      }),
    onSuccess: (res) => {
      toast.success(res?.message || 'Seluruh modul kelas berhasil diverifikasi & dikunci untuk cetak rapor.');
      queryClient.invalidateQueries({ queryKey: ['rapor-print-readiness'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-module-lock'] });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
      onRefetch?.();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengunci massal modul kelas');
    },
  });

  if (isLoading && !readiness) {
    return (
      <div className="px-3.5 py-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 flex items-center gap-2">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
        <span>Memeriksa status Tuntas &amp; Kunci modul untuk kesiapan cetak rapor...</span>
      </div>
    );
  }

  if (!readiness) return null;

  const isArchive = readiness.gate_mode === 'HISTORICAL_BYPASS';
  const isPolicyOpen = readiness.gate_mode === 'POLICY_OPEN';
  const isReady = readiness.gate_mode === 'ENFORCED_READY';
  const isBlocked = readiness.gate_mode === 'ENFORCED_BLOCKED';

  const pendingGates = readiness.gates.filter((g) => g.required && g.status === 'PENDING');
  const totalPendingItems = pendingGates.reduce((acc, g) => acc + g.pending_items.length, 0);

  const handleBulkLock = () => {
    if (!readiness || bulkLockMutation.isPending) return;
    const confirmed = window.confirm(
      `Verifikasi & Kunci Massal seluruh modul (Nilai Mapel, Kokurikuler ${readiness.kokurikuler_source}, & Ekskul) untuk kelas ${readiness.kelas_nama}?\n\nGunakan fitur ini jika nilai sudah lengkap (misal hasil backfill) agar wali kelas dapat segera mencetak rapor.`
    );
    if (!confirmed) return;
    bulkLockMutation.mutate();
  };

  // Colek WA ke guru pengampu mapel agar bersedia menekan "Tuntas & Kunci".
  const handleColekWa = (item: ReadinessGateItem['pending_items'][number]) => {
    const className = readiness?.kelas_nama || 'Kelas Binaan';
    const guruName = item.pic || 'Bapak/Ibu Guru Pengampu';
    const senderName = (user as any)?.full_name || (user as any)?.nama || 'Wali Kelas';
    const msg = [
      `Assalamu'alaikum / Salam hormat, Bapak/Ibu *${guruName}*.`,
      ``,
      `Sebagai wali kelas *${className}*, kami mohon kesediaan Bapak/Ibu untuk menuntaskan input nilai rapor mata pelajaran *${item.label}*${
        item.detail ? ` (${item.detail})` : ''
      }.`,
      ``,
      `Mohon setelah nilai lengkap, dapat menekan tombol *Tuntas & Kunci* pada modul mapel tersebut agar rapor kelas ini dapat segera dicetak.`,
      ``,
      `Terima kasih atas kerja samanya.`,
      `— ${senderName}`,
    ].join('\n');

    setWaModal({
      isOpen: true,
      title: `Colek WA • ${guruName}`,
      subtitle: `Pengingat kunci nilai ${item.label} (${className})`,
      defaultMessage: msg,
      defaultRecipientTarget: item.phone || undefined,
      defaultRecipientLabel: item.pic
        ? `${item.pic}${item.phone ? ` (${item.phone})` : ' (No. WA belum terdaftar)'}`
        : undefined,
    });
  };

  const renderChip = (gate: ReadinessGateItem) => {
    const isOk = gate.status === 'READY';
    const isNa = gate.status === 'NOT_APPLICABLE';
    return (
      <span
        key={gate.key}
        title={gate.summary}
        className={cn(
          'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border',
          isNa
            ? 'bg-slate-50 border-slate-200 text-slate-500 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-400'
            : isOk
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
            : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-300'
        )}
      >
        {isOk ? (
          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
        ) : isNa ? (
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
        ) : (
          <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
        )}
        <span>{gate.label}:</span>
        <span className="font-semibold">{gate.summary}</span>
      </span>
    );
  };

  return (
    <div
      className={cn(
        'rounded-2xl border p-3 shadow-2xs transition-colors space-y-2.5',
        isArchive
          ? 'bg-sky-50/70 border-sky-200/80 dark:bg-sky-950/25 dark:border-sky-800/70'
          : isBlocked
          ? 'bg-amber-50/70 border-amber-200/80 dark:bg-amber-950/25 dark:border-amber-800/70'
          : 'bg-emerald-50/60 border-emerald-200/80 dark:bg-emerald-950/20 dark:border-emerald-800/70'
      )}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 shrink-0">
            {isArchive ? (
              <Archive className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            ) : isPolicyOpen ? (
              <Unlock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : isReady ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                {isArchive
                  ? `Mode Arsip / Backfill Historis (${readiness.tahun_pelajaran_nama} · ${readiness.semester_nama}) — Cetak Rapor Terbuka`
                  : isPolicyOpen
                  ? 'Mode Cetak Terbuka (Penguncian Modul Dinonaktifkan di Setting Rapor)'
                  : isReady
                  ? 'Semua Prasyarat Tuntas & Terkunci — Siap Cetak Rapor Resmi'
                  : 'Pratinjau Draft Diizinkan · Cetak Resmi Terkunci'}
              </span>
              {isBlocked && (
                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 border border-amber-200 dark:border-amber-700">
                  {pendingGates.length} Bagian Menunggu Kunci
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {isArchive
                ? 'Periode lampau otomatis melewati penguncian modul live agar arsip rapor dapat langsung dicetak ulang.'
                : isBlocked
                ? 'Wali kelas tetap dapat membuka Pratinjau Rapor tiap siswa, namun Cetak Resmi / Unduh PDF / Publikasi Ortu terbuka otomatis setelah modul terkait dikunci.'
                : 'Seluruh input nilai yang disyaratkan Setting Rapor periode ini telah siap.'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {readiness.gates.map(renderChip)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
          {isBlocked && canKurikulumBulkLock && (
            <Button
              type="button"
              size="sm"
              onClick={handleBulkLock}
              disabled={bulkLockMutation.isPending}
              className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
              title="Khusus Waka Kurikulum/Admin: kunci seluruh modul kelas ini sekaligus (misal setelah backfill semester berjalan)"
            >
              {bulkLockMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
              )}
              <span>Verifikasi &amp; Kunci (Kurikulum)</span>
            </Button>
          )}
          {totalPendingItems > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setExpanded((v) => !v)}
              className="h-8 px-2.5 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold cursor-pointer"
            >
              <span>{expanded ? 'Tutup Rincian' : `Rincian (${totalPendingItems})`}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5 ml-1" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 ml-1" />
              )}
            </Button>
          )}
        </div>
      </div>

      {expanded && totalPendingItems > 0 && (
        <div className="pt-2 border-t border-amber-200/70 dark:border-amber-800/50 grid grid-cols-1 md:grid-cols-2 gap-2">
          {pendingGates.map((gate) => (
            <div
              key={`detail-${gate.key}`}
              className="rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-800 dark:text-slate-100">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  {gate.label}
                </span>
                <span className="text-amber-700 dark:text-amber-400">{gate.summary}</span>
              </div>
              <ul className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {gate.pending_items.map((item) => (
                  <li
                    key={item.id}
                    className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start justify-between gap-2 bg-slate-50/80 dark:bg-slate-800/50 rounded-lg px-2 py-1"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-800 dark:text-slate-100 block truncate">
                        {item.label}
                      </span>
                      {item.detail && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          {item.detail}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {item.pic && (
                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 text-right">
                          {item.pic}
                        </span>
                      )}
                      {gate.key === 'NILAI_MAPEL' && (
                        <button
                          type="button"
                          onClick={() => handleColekWa(item)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[9.5px] font-bold transition-colors cursor-pointer"
                          title={`Colek ${item.pic || 'guru pengampu'} via WA untuk mengunci nilai ${item.label}`}
                        >
                          <MessageCircle size={10} />
                          <span>Colek WA</span>
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {waModal.isOpen && (
        <UniversalSendWaModal
          isOpen={waModal.isOpen}
          onClose={() => setWaModal((prev) => ({ ...prev, isOpen: false }))}
          mode="PERSONAL"
          zIndex={90}
          title={waModal.title}
          subtitle={waModal.subtitle}
          defaultMessage={waModal.defaultMessage}
          defaultRecipientType="GURU"
          defaultRecipientTarget={waModal.defaultRecipientTarget}
          defaultRecipientLabel={waModal.defaultRecipientLabel}
        />
      )}
    </div>
  );
});

RaporReadinessBanner.displayName = 'RaporReadinessBanner';
