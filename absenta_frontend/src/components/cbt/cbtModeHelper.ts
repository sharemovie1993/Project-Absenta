import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import { useSocket } from '@/hooks/useSocket';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import { getServerNowMs } from '@/utils/attendance/time';
import type { CbtEventItem } from '@/types/cbt.types';

const CBT_POLL_JITTER_MS = 45000 + Math.floor(Math.random() * 15000);

export interface CbtStateUpdatePayload {
  tenant_id?: string;
  reason?: string;
  jadwal_ids?: string[];
  target_kelas_ids?: string[];
  status?: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  timestamp?: number;
}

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
  nowMs: number = getServerNowMs()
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
 * Helper SSOT: Cek apakah seluruh rangkaian tanggal ujian sebuah CbtEvent sudah lewat
 * (berdasarkan days_config atau matrix_draft.days terhadap tanggal lokal hari ini).
 * Digunakan agar banner pra-ujian / "Bebas Tugas Bank Soal" & mode ujian di Beranda Guru
 * otomatis mereda setelah fase ujian selesai.
 */
export function isCbtEventExpired(
  event?: Pick<CbtEventItem, 'days_config' | 'matrix_draft' | 'is_active'> | null,
  nowMs: number = getServerNowMs()
): boolean {
  if (!event) return true;
  if (event.is_active === false) return true;

  const rawDays =
    Array.isArray(event.days_config) && event.days_config.length > 0
      ? event.days_config
      : Array.isArray((event.matrix_draft as any)?.days)
      ? (event.matrix_draft as any).days
      : [];

  const validDates: string[] = [];
  for (const d of rawDays) {
    const rawTgl = d?.tanggal || d?.date;
    if (typeof rawTgl === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawTgl.trim())) {
      validDates.push(rawTgl.trim().slice(0, 10));
    }
  }

  if (validDates.length === 0) return false;

  validDates.sort();
  const lastExamDate = validDates[validDates.length - 1];

  let todayLocal: string;
  try {
    todayLocal = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
  } catch {
    todayLocal = new Date(nowMs).toISOString().slice(0, 10);
  }

  return todayLocal > lastExamDate;
}

/**
 * Hook Real-Time Sinkronisasi Event & Sesi CBT via Socket.IO.
 * Ketika Panitia melakukan switch event atau pengawas mengaktifkan/menjeda/menutup sesi:
 * 1) Patch React Query cache secara instan (<100ms) agar tombol UI langsung berubah tanpa menunggu refetch.
 * 2) Lakukan class-scoped filtering untuk SISWA agar kelas lain tidak melakukan refetch sia-sia.
 * 3) Debounce + jittered revalidation untuk mencegah thundering herd pada skala 3.000+ siswa.
 * 4) Reconnect catch-up jika perangkat sempat offline/sleep.
 */
export function useCbtRealtimeSync(enabled: boolean = true) {
  const queryClient = useQueryClient();
  const { subscribe, unsubscribe, isConnected } = useSocket();
  const user = useAuthStore((state) => state.user);

  const rawRole = String(
    user?.role?.name ||
      (typeof user?.role === 'string' ? user.role : (user as any)?.roleName) ||
      ''
  ).toUpperCase();
  const isSiswa = rawRole === 'SISWA';
  const studentKelasId =
    user?.siswa_profile?.kelas_id ||
    (user as any)?.siswa?.kelas_id ||
    (user as any)?.kelas_id ||
    '';

  const refetchTimerRef = useRef<number | null>(null);
  const kbmPeriodTimerRef = useRef<number | null>(null);
  const wasConnectedRef = useRef<boolean>(false);
  const hadDisconnectedRef = useRef<boolean>(false);

  const scheduleKbmOperationalInvalidation = useCallback(() => {
    if (kbmPeriodTimerRef.current !== null) {
      window.clearTimeout(kbmPeriodTimerRef.current);
      kbmPeriodTimerRef.current = null;
    }

    const delayMs = isSiswa
      ? 600 + Math.floor(Math.random() * 2400)
      : 150 + Math.floor(Math.random() * 450);

    kbmPeriodTimerRef.current = window.setTimeout(() => {
      kbmPeriodTimerRef.current = null;
      queryClient.invalidateQueries({ queryKey: ['jadwal-kbm-siswa-unified'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['staff-timeline-unified'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['unified-kbm-sessions'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['monitoring-sesi-absensi'], exact: false, refetchType: 'all' });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
    }, delayMs);
  }, [isSiswa, queryClient]);

  const scheduleJitteredInvalidation = useCallback(() => {
    if (refetchTimerRef.current !== null) {
      window.clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = null;
    }

    const delayMs = isSiswa
      ? 600 + Math.floor(Math.random() * 2400)
      : 150 + Math.floor(Math.random() * 450);

    refetchTimerRef.current = window.setTimeout(() => {
      refetchTimerRef.current = null;
      if (isSiswa) {
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.myExams(), exact: false, refetchType: 'all' });
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
      } else {
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' });
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' });
        queryClient.invalidateQueries({ queryKey: ['cbt-bank-soal-for-teacher-duty'], exact: false, refetchType: 'all' });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'], exact: false, refetchType: 'all' });
      }
    }, delayMs);
  }, [isSiswa, queryClient]);

  useEffect(() => {
    if (!enabled) return;

    const handleCbtStateUpdate = (payload?: CbtStateUpdatePayload) => {
      const jadwalIds = Array.isArray(payload?.jadwal_ids) ? payload.jadwal_ids : [];
      const targetKelasIds = Array.isArray(payload?.target_kelas_ids) ? payload.target_kelas_ids : [];
      const nextStatus = payload?.status;

      // 1. Immediate 0ms React Query cache patch untuk jadwal terdampak
      if (jadwalIds.length > 0 && nextStatus) {
        const idSet = new Set(jadwalIds);

        queryClient.setQueryData<any[]>(cbtQueryKeys.myExams(), (prev) => {
          if (!Array.isArray(prev)) return prev;
          let changed = false;
          const next = prev.map((item) => {
            if (item && idSet.has(item.id) && item.status_jadwal !== nextStatus) {
              changed = true;
              return { ...item, status_jadwal: nextStatus };
            }
            return item;
          });
          return changed ? next : prev;
        });

        queryClient.setQueriesData<any[]>(
          { queryKey: ['my-pengawas-cbt-schedules'], exact: false },
          (prev) => {
            if (!Array.isArray(prev)) return prev;
            let changed = false;
            const next = prev.map((item) => {
              if (item && idSet.has(item.id) && item.status !== nextStatus) {
                changed = true;
                return { ...item, status: nextStatus };
              }
              return item;
            });
            return changed ? next : prev;
          }
        );

        queryClient.setQueriesData<any>(
          { queryKey: cbtQueryKeys.jadwal(), exact: false },
          (prev) => {
            if (!prev || !Array.isArray(prev.items)) return prev;
            let changed = false;
            const nextItems = prev.items.map((item: any) => {
              if (item && idSet.has(item.id) && item.status !== nextStatus) {
                changed = true;
                return { ...item, status: nextStatus };
              }
              return item;
            });
            return changed ? { ...prev, items: nextItems } : prev;
          }
        );

        for (const jid of idSet) {
          queryClient.setQueryData<any>(cbtQueryKeys.jadwalDetail(jid), (prev) => {
            if (!prev || prev.status === nextStatus) return prev;
            return { ...prev, status: nextStatus };
          });
        }
      }

      // 2. Class-scoped filtering untuk SISWA: hindari refetch jika bukan kelas siswa
      if (isSiswa && targetKelasIds.length > 0 && studentKelasId) {
        const cachedExams = queryClient.getQueryData<any[]>(cbtQueryKeys.myExams());
        const idSet = new Set(jadwalIds);
        const matchesCachedExam =
          Array.isArray(cachedExams) && cachedExams.some((item) => item && idSet.has(item.id));
        const matchesStudentClass = targetKelasIds.includes(studentKelasId);

        if (!matchesStudentClass && !matchesCachedExam) {
          return;
        }
      }

      // 3. Debounced + jittered background revalidation
      scheduleJitteredInvalidation();
    };

    const handleKbmOperationalPeriodUpdate = () => {
      scheduleKbmOperationalInvalidation();
    };

    subscribe('cbt_state_update', handleCbtStateUpdate);
    subscribe('kbm_operational_period_update', handleKbmOperationalPeriodUpdate);
    return () => {
      unsubscribe('cbt_state_update', handleCbtStateUpdate);
      unsubscribe('kbm_operational_period_update', handleKbmOperationalPeriodUpdate);
      if (refetchTimerRef.current !== null) {
        window.clearTimeout(refetchTimerRef.current);
        refetchTimerRef.current = null;
      }
      if (kbmPeriodTimerRef.current !== null) {
        window.clearTimeout(kbmPeriodTimerRef.current);
        kbmPeriodTimerRef.current = null;
      }
    };
  }, [enabled, subscribe, unsubscribe, queryClient, isSiswa, studentKelasId, scheduleJitteredInvalidation, scheduleKbmOperationalInvalidation]);

  // 4. Reconnect catch-up: jika perangkat sempat terputus lalu tersambung kembali, segarkan state CBT
  useEffect(() => {
    if (!enabled) {
      wasConnectedRef.current = false;
      hadDisconnectedRef.current = false;
      return;
    }

    if (isConnected) {
      if (!wasConnectedRef.current && hadDisconnectedRef.current) {
        scheduleJitteredInvalidation();
      }
      wasConnectedRef.current = true;
    } else {
      if (wasConnectedRef.current) {
        hadDisconnectedRef.current = true;
      }
      wasConnectedRef.current = false;
    }
  }, [enabled, isConnected, scheduleJitteredInvalidation]);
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
