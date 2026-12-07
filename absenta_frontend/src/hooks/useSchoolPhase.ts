import { useQuery } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import { requestWithFallback } from '../api/apiUtils';

export type SchoolPhaseCode =
  | 'LIBUR_RESMI'
  | 'RAMADHAN'
  | 'PASCA_ASAS'
  | 'PEKAN_P5'
  | 'UKK'
  | 'UJIAN_SEKOLAH'
  | 'CLASSMEETING'
  | 'MPLS'
  | 'RAPAT_IHT'
  | 'NON_KBM'
  | 'KBM_BLOK'
  | 'WEEKEND'
  | 'NORMAL_KBM';

export interface SchoolPhasePayload {
  date: string;
  timezone?: string;
  timezone_label?: string;
  day_name: string;
  formatted_date: string;
  primary_phase: SchoolPhaseCode;
  title: string;
  subtitle: string;
  date_range: { start: string; end: string } | null;
  is_holiday: boolean;
  is_weekend: boolean;
  is_ramadhan: boolean;
  is_kbm_suspended: boolean;
  kaih_active: boolean;
  kaih_label: string | null;
  secondary_badges: string[];
  is_partial_scope?: boolean;
  backfill_guard_active?: boolean;
  backfill_guard_label?: string | null;
}

export async function getActiveSchoolPhase(): Promise<{ success: boolean; data: SchoolPhasePayload }> {
  return requestWithFallback<{ success: boolean; data: SchoolPhasePayload }>('get', '/me/school-phase', {
    headers: { 'X-Skip-403-Redirect': 'true' },
  });
}

/**
 * SSoT Hook Global: Mendeteksi fase operasional sekolah hari ini (Libur Resmi/Semester,
 * Ramadhan, Akhir Pekan, Pasca-ASAS, Pekan P5, UKK, Classmeeting, KBM Blok, dll.)
 * untuk SELURUH role tanpa duplikasi.
 */
export function useSchoolPhase() {
  const { user } = useAuth();
  const tenantId = user?.tenant_id;

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['school-phase', tenantId || ''],
    queryFn: async () => {
      const res = await getActiveSchoolPhase();
      return res.data;
    },
    enabled: !!tenantId && tenantId !== 'system',
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return {
    phase: data || null,
    isLoading,
    refetch,
  };
}
