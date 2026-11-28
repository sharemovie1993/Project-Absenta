import { useState, useEffect, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import { useSocket } from '@/hooks/useSocket';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import type { CbtEventItem } from '@/types/cbt.types';

const CBT_POLL_JITTER_MS = 45000 + Math.floor(Math.random() * 15000);

/**
 * Helper SSOT: Cek apakah sesi ujian siswa sedang berlangsung atau sudah memasuki jam ujiannya.
 */
export function isStudentExamInFocusWindow(
  item: {
    status_peserta?: string | null;
    status_jadwal?: string | null;
    tanggal_mulai?: string | null;
    tanggal_selesai?: string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (item.status_peserta === 'FINISHED' || item.status_peserta === 'DISQUALIFIED') return false;
  if (item.status_jadwal === 'ACTIVE' || item.status_jadwal === 'PAUSED') return true;
  if (item.status_jadwal === 'DRAFT') {
    const start = item.tanggal_mulai ? new Date(item.tanggal_mulai).getTime() : NaN;
    const end = item.tanggal_selesai ? new Date(item.tanggal_selesai).getTime() : NaN;
    return !Number.isNaN(start) && !Number.isNaN(end) && nowMs >= start && nowMs <= end;
  }
  return false;
}

/**
 * Hook Real-Time Sinkronisasi Event & Sesi CBT via Socket.IO.
 * Ketika Panitia melakukan switch event atau pengawas mengaktifkan/menjeda/menutup sesi,
 * seluruh query CBT Siswa, Guru, & Action Hub otomatis di-invalidate seketika.
 */
export function useCbtRealtimeSync(enabled: boolean = true) {
  const queryClient = useQueryClient();
  const { subscribe, unsubscribe } = useSocket();

  useEffect(() => {
    if (!enabled) return;

    const handleCbtStateUpdate = () => {
      queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['cbt-bank-soal-for-teacher-duty'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
    };

    subscribe('cbt_state_update', handleCbtStateUpdate);
    return () => {
      unsubscribe('cbt_state_update', handleCbtStateUpdate);
    };
  }, [enabled, subscribe, unsubscribe, queryClient]);
}

export type CbtOperationMode = 'MANDIRI' | 'ORKESTRASI';

export interface CbtModeConfig {
  mode: CbtOperationMode;
  eventName: string; // Misal: "Penilaian Akhir Semester (PAS) Ganjil"
  eventId?: string;
  targetTingkat?: number[]; // Misal [10, 11, 12] atau [12]
  lockTeacherScheduling: boolean;
  activeSince: string;
  updatedBy?: string;
}

const CBT_MODE_STORAGE_KEY_PREFIX = 'cbt_operation_mode_';

export function getCbtModeConfigKey(tenantId?: string): string {
  return `${CBT_MODE_STORAGE_KEY_PREFIX}${tenantId || 'global'}`;
}

export function getDefaultCbtModeConfig(): CbtModeConfig {
  return {
    mode: 'ORKESTRASI',
    eventName: 'Penilaian Akhir Semester (PAS) Ganjil',
    targetTingkat: [10, 11, 12],
    lockTeacherScheduling: true,
    activeSince: new Date().toISOString(),
  };
}

export function loadCbtModeConfig(tenantId?: string): CbtModeConfig {
  if (typeof window === 'undefined') return getDefaultCbtModeConfig();
  try {
    const raw = localStorage.getItem(getCbtModeConfigKey(tenantId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.mode === 'MANDIRI' || parsed.mode === 'ORKESTRASI')) {
        return {
          ...parsed,
          targetTingkat: Array.isArray(parsed.targetTingkat) && parsed.targetTingkat.length > 0
            ? parsed.targetTingkat
            : [10, 11, 12],
        };
      }
    }
  } catch (err) {
    console.error('Failed to parse cbt mode config', err);
  }
  return getDefaultCbtModeConfig();
}

export function saveCbtModeConfig(config: CbtModeConfig, tenantId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getCbtModeConfigKey(tenantId), JSON.stringify(config));
    window.dispatchEvent(new CustomEvent('cbt-mode-changed', { detail: config }));
  } catch (err) {
    console.error('Failed to save cbt mode config', err);
  }
}

/**
 * Custom Hook untuk Sinkronisasi Real-time Mode Operasional CBT & Active Event
 */
export function useCbtOperationMode() {
  const { user } = useAuthStore();
  const tenantId = user?.tenant_id;

  const [localConfig, setLocalConfig] = useState<CbtModeConfig>(() => loadCbtModeConfig(tenantId));

  // Query Konfigurasi Event Aktif dari Database SSoT Backend
  const { data: eventsData } = useQuery({
    queryKey: cbtQueryKeys.eventsSummary(),
    queryFn: () => cbtApi.getEventsSummary(),
    staleTime: 30 * 1000,
    refetchInterval: CBT_POLL_JITTER_MS,
  });

  const activeEvent = eventsData?.active_event;

  useEffect(() => {
    setLocalConfig(loadCbtModeConfig(tenantId));
  }, [tenantId]);

  // Sinkronkan localStorage dengan Event Aktif SSoT dari server secara otomatis
  useEffect(() => {
    if (!activeEvent) return;
    const isEventMandiri = activeEvent.tipe_pelaksanaan === 'MANDIRI';
    const nextMode: CbtOperationMode = isEventMandiri ? 'MANDIRI' : 'ORKESTRASI';
    const nextLock = activeEvent.lock_teacher_scheduling ?? !isEventMandiri;
    const nextTarget =
      Array.isArray(activeEvent.target_tingkat) && activeEvent.target_tingkat.length > 0
        ? activeEvent.target_tingkat
        : [10, 11, 12];

    const isSame =
      localConfig.eventId === activeEvent.id &&
      localConfig.eventName === activeEvent.nama_event &&
      localConfig.mode === nextMode &&
      localConfig.lockTeacherScheduling === nextLock &&
      JSON.stringify(localConfig.targetTingkat || []) === JSON.stringify(nextTarget);

    if (!isSame) {
      const synced: CbtModeConfig = {
        ...localConfig,
        mode: nextMode,
        eventId: activeEvent.id,
        eventName: activeEvent.nama_event,
        targetTingkat: nextTarget,
        lockTeacherScheduling: nextLock,
        activeSince: activeEvent.updated_at || localConfig.activeSince || new Date().toISOString(),
      };
      saveCbtModeConfig(synced, tenantId);
      setLocalConfig(synced);
    }
  }, [activeEvent, localConfig, tenantId]);

  useEffect(() => {
    const handleModeChange = (e: Event) => {
      const custom = e as CustomEvent<CbtModeConfig>;
      if (custom.detail) {
        setLocalConfig(custom.detail);
      }
    };
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === getCbtModeConfigKey(tenantId)) {
        setLocalConfig(loadCbtModeConfig(tenantId));
      }
    };

    window.addEventListener('cbt-mode-changed', handleModeChange);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('cbt-mode-changed', handleModeChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [tenantId]);

  const updateMode = useCallback(
    (newMode: CbtOperationMode, newEventName?: string) => {
      const updated: CbtModeConfig = {
        ...localConfig,
        mode: newMode,
        eventName: newEventName !== undefined ? newEventName : localConfig.eventName,
        lockTeacherScheduling: newMode === 'ORKESTRASI',
        activeSince: new Date().toISOString(),
        updatedBy: user?.nama || user?.name || 'Panitia',
      };
      saveCbtModeConfig(updated, tenantId);
      setLocalConfig(updated);
    },
    [localConfig, tenantId, user]
  );

  const updateActiveEvent = useCallback(
    (event: CbtEventItem) => {
      const isEventMandiri = event.tipe_pelaksanaan === 'MANDIRI';
      const updated: CbtModeConfig = {
        ...localConfig,
        mode: isEventMandiri ? 'MANDIRI' : 'ORKESTRASI',
        eventId: event.id,
        eventName: event.nama_event,
        targetTingkat: Array.isArray(event.target_tingkat) && event.target_tingkat.length > 0
          ? event.target_tingkat
          : [10, 11, 12],
        lockTeacherScheduling: event.lock_teacher_scheduling ?? !isEventMandiri,
        activeSince: new Date().toISOString(),
        updatedBy: user?.nama || user?.name || 'Panitia',
      };
      saveCbtModeConfig(updated, tenantId);
      setLocalConfig(updated);
    },
    [localConfig, tenantId, user]
  );

  const effectiveMode: CbtOperationMode = activeEvent
    ? (activeEvent.tipe_pelaksanaan === 'MANDIRI' ? 'MANDIRI' : 'ORKESTRASI')
    : localConfig.mode;
  const effectiveEventName = activeEvent?.nama_event || localConfig.eventName;
  const effectiveEventId = activeEvent?.id || localConfig.eventId;
  const effectiveTargetTingkat = useMemo(() => {
    if (activeEvent?.target_tingkat && activeEvent.target_tingkat.length > 0) {
      return activeEvent.target_tingkat;
    }
    return localConfig.targetTingkat || [10, 11, 12];
  }, [activeEvent, localConfig.targetTingkat]);
  const effectiveLockTeacherScheduling = activeEvent?.lock_teacher_scheduling ?? localConfig.lockTeacherScheduling;

  return {
    config: {
      ...localConfig,
      eventName: effectiveEventName,
      eventId: effectiveEventId,
      targetTingkat: effectiveTargetTingkat,
      lockTeacherScheduling: effectiveLockTeacherScheduling,
    },
    mode: effectiveMode,
    eventName: effectiveEventName,
    eventId: effectiveEventId,
    targetTingkat: effectiveTargetTingkat,
    isOrkestrasi: effectiveMode === 'ORKESTRASI',
    isMandiri: effectiveMode === 'MANDIRI',
    lockTeacherScheduling: effectiveLockTeacherScheduling,
    activeEvent,
    tokenRefreshInterval: activeEvent?.token_refresh_interval ?? 0,
    strictBrowserGuard: activeEvent?.strict_browser_guard ?? true,
    updateMode,
    updateActiveEvent,
  };
}

/**
 * Resolusi Tahun Pelajaran & Semester efektif untuk sebuah Event CBT.
 * Prioritaskan konteks akademik milik Event CBT terlebih dahulu (mencegah event Genap
 * tersimpan dengan semester_id Ganjil saat persiapan pra-pergantian semester).
 */
export function resolveEventAcademicContext(params: {
  activeEvent?: Pick<CbtEventItem, 'tahun_pelajaran_id' | 'semester'> | null;
  activeTp?: { id?: string } | null;
  activeSemester?: { id?: string; tahun_pelajaran_id?: string; nama_semester?: string } | null;
  allSemesters?: Array<{ id: string; tahun_pelajaran_id?: string; nama_semester?: string; nama?: string; is_active?: boolean }>;
}): { effectiveTpId?: string; effectiveSemId?: string } {
  const { activeEvent, activeTp, activeSemester, allSemesters = [] } = params;
  const effectiveTpId = activeEvent?.tahun_pelajaran_id || activeTp?.id;

  const tpSemesters = effectiveTpId
    ? allSemesters.filter((s) => !s.tahun_pelajaran_id || s.tahun_pelajaran_id === effectiveTpId)
    : allSemesters;

  let effectiveSemId: string | undefined;

  if (activeEvent?.semester && tpSemesters.length > 0) {
    const target = String(activeEvent.semester).toUpperCase().trim();
    const isGenapTarget = target.includes('GENAP') || target === '2';
    const isGanjilTarget = target.includes('GANJIL') || target.includes('GASAL') || target === '1';

    const matched = tpSemesters.find((s) => {
      const semName = String(s.nama_semester || s.nama || '').toUpperCase().trim();
      if (isGenapTarget) return semName.includes('GENAP') || /\b2\b/.test(semName);
      if (isGanjilTarget) return semName.includes('GANJIL') || semName.includes('GASAL') || /\b1\b/.test(semName);
      return semName.includes(target);
    });
    if (matched?.id) {
      effectiveSemId = matched.id;
    }
  }

  if (!effectiveSemId) {
    if (activeSemester?.id && (!effectiveTpId || !activeSemester.tahun_pelajaran_id || activeSemester.tahun_pelajaran_id === effectiveTpId)) {
      effectiveSemId = activeSemester.id;
    } else {
      effectiveSemId = tpSemesters.find((s) => s.is_active)?.id || tpSemesters[0]?.id || activeSemester?.id;
    }
  }

  return { effectiveTpId, effectiveSemId };
}
