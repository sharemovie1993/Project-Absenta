import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/axiosInstance';
import type { CooperativeSettings } from '../components/cooperative/settings/types';

export type CoopMemberTypeKey = 'TEACHER' | 'STUDENT' | 'GENERAL';

export interface AllowedMemberTypesResult {
  allowTeacher: boolean;
  allowStudent: boolean;
  allowGeneral: boolean;
  allowedTypes: CoopMemberTypeKey[];
  isLoading: boolean;
}

/**
 * Hook SSOT untuk membaca kebijakan Jenis Anggota Koperasi yang diizinkan tenant.
 * Menggunakan queryKey yang sama dengan Settings.tsx ('koperasi-settings-detail')
 * agar perubahan sakelar di Pengaturan Koperasi langsung berefek ke seluruh modul.
 */
export function useAllowedMemberTypes(): AllowedMemberTypesResult {
  const { data, isLoading } = useQuery({
    queryKey: ['koperasi-settings-detail'],
    queryFn: async () => {
      try {
        const res = await api.get('/cooperative/settings');
        return (res.data?.data || {}) as CooperativeSettings;
      } catch {
        return {} as CooperativeSettings;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  return useMemo(() => {
    const rawTeacher = data?.cooperative_allow_member_teacher !== 'false';
    const rawStudent = data?.cooperative_allow_member_student !== 'false';
    const rawGeneral = data?.cooperative_allow_member_general !== 'false';

    // Guard: jika entah bagaimana ketiganya false, fallback ke TEACHER agar tidak terkunci
    const anyAllowed = rawTeacher || rawStudent || rawGeneral;
    const allowTeacher = anyAllowed ? rawTeacher : true;
    const allowStudent = anyAllowed ? rawStudent : false;
    const allowGeneral = anyAllowed ? rawGeneral : false;

    const allowedTypes: CoopMemberTypeKey[] = [];
    if (allowTeacher) allowedTypes.push('TEACHER');
    if (allowStudent) allowedTypes.push('STUDENT');
    if (allowGeneral) allowedTypes.push('GENERAL');

    return {
      allowTeacher,
      allowStudent,
      allowGeneral,
      allowedTypes,
      isLoading,
    };
  }, [
    data?.cooperative_allow_member_teacher,
    data?.cooperative_allow_member_student,
    data?.cooperative_allow_member_general,
    isLoading,
  ]);
}

/**
 * Normalisasi string tipe anggota dari DB (TEACHER/STAFF/GURU, STUDENT/SISWA, GENERAL/EXTERNAL/UMUM)
 */
export function normalizeCoopMemberType(rawType?: string | null): CoopMemberTypeKey {
  const t = String(rawType || '').toUpperCase().trim();
  if (t === 'STUDENT' || t === 'SISWA') return 'STUDENT';
  if (t === 'GENERAL' || t === 'EXTERNAL' || t === 'UMUM') return 'GENERAL';
  return 'TEACHER';
}
