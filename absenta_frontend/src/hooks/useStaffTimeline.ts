import { useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../store/authStore';
import { useSocket } from './useSocket';
import { toLocalDate } from '../utils/attendance/time';
import { normalizeFromSesiAbsensi, type KbmItem } from '../utils/kbm-normalizer';

/**
 * useStaffTimeline
 * Menggunakan SATU KABEL tunggal (GET /attendance/sesi-absensi?include_scheduled=true)
 * yang sama persis dengan Monitoring KBM & Presensi Ops.
 * Seluruh agregasi slot jam, kalkulasi shift, status server-side dihitung di Backend.
 */
export const useStaffTimeline = (guruId?: string, options?: { enabled?: boolean }) => {
  const { token } = useAuthStore();
  const { subscribe, unsubscribe } = useSocket();
  const today = toLocalDate();

  const isQueryEnabled = !!token && !!guruId && (options?.enabled ?? true);

  // Endpoint tunggal terpadu: Sumber yang sama, Mesin yang sama
  const { data: timelineRes, isLoading, refetch } = useQuery({
    queryKey: ['staff-timeline-unified', guruId, today],
    queryFn: async () => {
      const { getSesiAbsensiList } = await import('../api/attendanceGerbang.api');
      return getSesiAbsensiList({ 
        tanggal: today, 
        guru_id: guruId, 
        include_scheduled: true, 
        summary: true, 
        limit: 100 
      } as any);
    },
    enabled: isQueryEnabled,
    staleTime: 30000,
  });

  // Gunakan normalizer tunggal — shape identik dengan Monitoring KBM & Ops
  const timelineItems: KbmItem[] = useMemo(() => {
    const rawData = timelineRes?.data;
    const items = Array.isArray(rawData)
      ? rawData
      : Array.isArray(rawData?.data)
      ? rawData.data
      : Array.isArray(timelineRes?.items)
      ? timelineRes.items
      : [];
    return items.map((item: any) => normalizeFromSesiAbsensi(item));
  }, [timelineRes]);

  const operationalPeriods = useMemo(() => {
    const rawPeriods =
      (timelineRes as any)?.data?.operational_periods ||
      (timelineRes as any)?.operational_periods ||
      [];
    return Array.isArray(rawPeriods) ? rawPeriods : [];
  }, [timelineRes]);

  // Sockets untuk update real-time (Anti-Thundering Herd: Debounced Guard)
  useEffect(() => {
    if (!guruId) return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleSesiChange = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        refetch();
      }, 2500);
    };

    subscribe(`sesi:created:${guruId}`, handleSesiChange);
    subscribe(`sesi:updated:${guruId}`, handleSesiChange);
    subscribe('sesi_status_update', handleSesiChange);
    subscribe('kbm_operational_period_update', handleSesiChange);
    subscribe('absen_guru_update', handleSesiChange);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubscribe(`sesi:created:${guruId}`, handleSesiChange);
      unsubscribe(`sesi:updated:${guruId}`, handleSesiChange);
      unsubscribe('sesi_status_update', handleSesiChange);
      unsubscribe('kbm_operational_period_update', handleSesiChange);
      unsubscribe('absen_guru_update', handleSesiChange);
    };
  }, [guruId, subscribe, unsubscribe, refetch]);

  return {
    timelineItems,
    operationalPeriods,
    isLoading,
    refetch,
    impact: {
      totalStudents: timelineItems.reduce((acc: number, curr: KbmItem) => acc + (curr.summary?.total || 0), 0),
      totalSessions: timelineItems.length,
      attendanceRate: (() => {
        const total = timelineItems.reduce((acc: number, curr: KbmItem) => acc + (curr.summary?.total || 0), 0);
        if (total === 0) return 0;
        const hadir = timelineItems.reduce((acc: number, curr: KbmItem) => acc + (curr.summary?.hadir || 0), 0);
        return Math.round((hadir / total) * 100);
      })()
    }
  };
};
