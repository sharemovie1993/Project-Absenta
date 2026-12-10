import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, Unlock, Loader2, ShieldCheck, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { raporApi, type RaporModuleKey } from '@/api/rapor.api';
import { useCapabilities } from '@/hooks/useCapabilities';
import { Button } from '@/components/ui/Button';
import { Modal, ModalFooter } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';

export interface ModuleFinalizationBarProps {
  moduleKey: RaporModuleKey;
  scopeKey?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string | null;
  mapelId?: string | null;
  jenisKegiatanId?: string | null;
  entityLabel?: string;
  disabled?: boolean;
  canSelfUnlock?: boolean;
  onBeforeLock?: () => Promise<boolean> | boolean;
  onLockStatusChange?: (locked: boolean, lockedByName?: string | null) => void;
  compact?: boolean;
  className?: string;
}

interface SoftCheckItem {
  key: string;
  label: string;
  status: 'OK' | 'PENDING';
  detail: string;
}

interface LockMutationVars {
  nextLocked: boolean;
  force?: boolean;
  reason?: string | null;
}

export const ModuleFinalizationBar: React.FC<ModuleFinalizationBarProps> = ({
  moduleKey,
  scopeKey,
  tahunPelajaranId,
  semesterId,
  kelasId,
  mapelId,
  jenisKegiatanId,
  entityLabel = 'Modul ini',
  disabled = false,
  canSelfUnlock = false,
  onBeforeLock,
  onLockStatusChange,
  compact = false,
  className,
}) => {
  const queryClient = useQueryClient();
  const { isAdmin, isKepalaSekolah, hasCapability } = useCapabilities();
  const [softWarnings, setSoftWarnings] = useState<{
    warnings: string[];
    items: SoftCheckItem[];
  } | null>(null);
  const canUnlock =
    canSelfUnlock ||
    isAdmin ||
    isKepalaSekolah ||
    hasCapability('academic.manage.academic') ||
    hasCapability('dashboard.view.kepsek') ||
    moduleKey === 'WALAS';

  const enabled = Boolean(scopeKey && tahunPelajaranId && semesterId);

  const { data: statusRes, isLoading } = useQuery({
    queryKey: ['rapor-module-lock', moduleKey, scopeKey, tahunPelajaranId, semesterId],
    queryFn: () =>
      raporApi.getModuleFinalizationStatus({
        module_key: moduleKey,
        scope_key: scopeKey!,
        tahun_pelajaran_id: tahunPelajaranId!,
        semester_id: semesterId!,
      }),
    enabled,
    staleTime: 20_000,
  });

  const lockState = statusRes?.data;
  const isLocked = Boolean(lockState?.is_locked);
  const isArchive = Boolean(lockState?.is_archive_period);

  useEffect(() => {
    onLockStatusChange?.(isLocked, lockState?.locked_by_name);
  }, [isLocked, lockState?.locked_by_name, onLockStatusChange]);

  const mutation = useMutation({
    mutationFn: (vars: LockMutationVars) =>
      raporApi.setModuleFinalizationLock({
        module_key: moduleKey,
        scope_key: scopeKey!,
        tahun_pelajaran_id: tahunPelajaranId!,
        semester_id: semesterId!,
        is_locked: vars.nextLocked,
        kelas_id: kelasId ?? undefined,
        mapel_id: mapelId ?? undefined,
        jenis_kegiatan_id: jenisKegiatanId ?? undefined,
        force_soft_lock: vars.force,
        unlock_reason: vars.reason ?? undefined,
      }),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.nextLocked
          ? `${entityLabel} ditandai Tuntas & Dikunci untuk Cetak Rapor.`
          : `Kunci ${entityLabel} dibuka kembali.`
      );
      queryClient.invalidateQueries({
        queryKey: ['rapor-module-lock', moduleKey, scopeKey, tahunPelajaranId, semesterId],
      });
      queryClient.invalidateQueries({ queryKey: ['rapor-print-readiness'] });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
    },
    onError: (err: any) => {
      const data = err?.response?.data;
      if (data?.code === 'SOFT_WARNINGS') {
        setSoftWarnings({
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
          items: Array.isArray(data.items) ? data.items : [],
        });
        return;
      }
      toast.error(data?.message || err?.message || 'Gagal memperbarui status kunci modul');
    },
  });

  if (!enabled) return null;

  const handleToggle = async (targetLock: boolean) => {
    if (disabled || mutation.isPending) return;
    if (targetLock && onBeforeLock) {
      const ok = await onBeforeLock();
      if (!ok) return;
    }
    if (targetLock) {
      const confirmed = window.confirm(
        `Tandai ${entityLabel} Tuntas & Kunci ke Rapor?\n\nSistem akan menjalankan SOP pengecekan butir (nilai seluruh siswa, kolom CP, dan nilai akhir/rapor final) sebelum mengunci.`
      );
      if (!confirmed) return;
      mutation.mutate({ nextLocked: true });
      return;
    }
    const reason = window.prompt(
      `Buka kembali kunci ${entityLabel}?\n\nTuliskan alasan buka kunci (wajib, akan tercatat pada jejak audit):`,
      ''
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error('Alasan buka kunci wajib diisi.');
      return;
    }
    mutation.mutate({ nextLocked: false, reason: reason.trim() });
  };

  const handleForceLock = () => {
    setSoftWarnings(null);
    mutation.mutate({ nextLocked: true, force: true });
  };

  const softWarningModal = (
    <Modal
      isOpen={Boolean(softWarnings)}
      onClose={() => setSoftWarnings(null)}
      title="Pengecekan Butir Belum Lengkap"
      size="md"
      zIndex={300}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-900 dark:text-amber-200">
            Sistem menemukan butir yang belum lengkap pada {entityLabel}. Anda tetap dapat mengunci modul ini, namun
            kekurangan tersebut akan tercatat pada jejak audit dan berisiko pada cetak rapor.
          </p>
        </div>

        {(softWarnings?.items || []).length > 0 && (
          <div className="space-y-2">
            {(softWarnings?.items || []).map((it) => (
              <div
                key={it.key}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {it.status === 'OK' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <span className="text-sm font-medium truncate">{it.label}</span>
                </div>
                <span
                  className={cn(
                    'text-xs font-bold shrink-0',
                    it.status === 'OK'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  {it.detail}
                </span>
              </div>
            ))}
          </div>
        )}

        {(softWarnings?.warnings || []).length > 0 && (
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
            {softWarnings!.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        )}

        <ModalFooter>
          <Button type="button" variant="outline" onClick={() => setSoftWarnings(null)}>
            Batal &amp; Lengkapi Dulu
          </Button>
          <Button
            type="button"
            onClick={handleForceLock}
            disabled={mutation.isPending}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            {mutation.isPending && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
            Tetap Kunci (Paksa)
          </Button>
        </ModalFooter>
      </div>
    </Modal>
  );

  if (compact) {
    return (
      <>
        <div className={cn('inline-flex items-center gap-1.5', className)}>
        {isLocked ? (
          <>
            <span
              className="inline-flex items-center gap-1.5 px-2.5 h-[36px] rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
              title={
                lockState?.locked_by_name
                  ? `Tuntas & Dikunci oleh ${lockState.locked_by_name}`
                  : 'Tuntas & Dikunci ke Rapor'
              }
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Tuntas &amp; Terkunci</span>
            </span>
            {canUnlock && !isArchive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleToggle(false)}
                disabled={mutation.isPending}
                className="h-[36px] px-2.5 rounded-xl text-xs font-bold border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40 cursor-pointer"
                title="Buka kunci agar nilai dapat direvisi"
              >
                {mutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 mr-1" />
                )}
                <span>Buka Kunci</span>
              </Button>
            )}
          </>
        ) : (
          !isArchive && (
            <Button
              type="button"
              variant="outline"
              onClick={() => handleToggle(true)}
              disabled={disabled || isLoading || mutation.isPending}
              className="h-[36px] px-3 rounded-xl text-xs font-bold border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50 cursor-pointer"
              title="Tandai input modul ini tuntas dan kunci untuk kesiapan cetak rapor"
            >
              {mutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5 mr-1.5" />
              )}
              <span>Tuntas &amp; Kunci</span>
            </Button>
          )
        )}
      </div>
        {softWarningModal}
      </>
    );
  }

  return (
    <>
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs',
        isLocked
          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800/70 dark:text-emerald-200'
          : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300',
        className
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isLocked ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        ) : (
          <Unlock className="w-4 h-4 text-slate-400 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="font-bold truncate">
            {isLocked
              ? `${entityLabel} Tuntas & Terkunci untuk Rapor`
              : `${entityLabel} Masih Draf Terbuka`}
          </p>
          <p className="text-[11px] opacity-80 truncate">
            {isLocked
              ? `Dikunci${lockState?.locked_by_name ? ` oleh ${lockState.locked_by_name}` : ''}. Guru pengampu dapat membuka kunci sendiri untuk revisi.`
              : 'Pastikan seluruh nilai sudah disimpan lalu klik "Tuntas & Kunci" agar wali kelas dapat mencetak rapor.'}
          </p>
        </div>
      </div>

      {!isArchive && (
        <div className="flex items-center gap-2 shrink-0">
          {isLocked ? (
            canUnlock && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleToggle(false)}
                disabled={mutation.isPending}
                className="h-8 px-3 rounded-xl border-amber-300 text-amber-800 bg-white hover:bg-amber-50 dark:bg-slate-900 dark:border-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer"
              >
                {mutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 mr-1" />
                )}
                <span>Buka Kunci</span>
              </Button>
            )
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => handleToggle(true)}
              disabled={disabled || isLoading || mutation.isPending}
              className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {mutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5 mr-1.5" />
              )}
              <span>Tuntas &amp; Kunci ke Rapor</span>
            </Button>
          )}
        </div>
      )}
    </div>
    {softWarningModal}
    </>
  );
};
