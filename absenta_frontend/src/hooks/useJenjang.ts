import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import { getMyTenant, Tenant } from '../api/tenants.api';

export interface TeachingLoadStandard {
  minJp: number;
  maxJp: number;
  jpMinutes: number;
  regulation: string;
}

export interface JenjangConfig {
  tingkatMin: number;
  tingkatMax: number;
  label: string;
  teachingLoad: TeachingLoadStandard;
}

export const JENJANG_CONFIGS: Record<string, JenjangConfig> = {
  SD:  { tingkatMin: 1,  tingkatMax: 6,  label: 'Sekolah Dasar',             teachingLoad: { minJp: 24, maxJp: 36, jpMinutes: 35, regulation: 'Permendikbud 15/2018' } },
  MI:  { tingkatMin: 1,  tingkatMax: 6,  label: 'Madrasah Ibtidaiyah',       teachingLoad: { minJp: 24, maxJp: 36, jpMinutes: 35, regulation: 'Permendikbud 15/2018' } },
  SMP: { tingkatMin: 7,  tingkatMax: 9,  label: 'Sekolah Menengah Pertama',  teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 40, regulation: 'Permendikbud 15/2018' } },
  MTs: { tingkatMin: 7,  tingkatMax: 9,  label: 'Madrasah Tsanawiyah',       teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 40, regulation: 'Permendikbud 15/2018' } },
  SMA: { tingkatMin: 10, tingkatMax: 12, label: 'Sekolah Menengah Atas',     teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 45, regulation: 'Permendikbud 15/2018' } },
  MA:  { tingkatMin: 10, tingkatMax: 12, label: 'Madrasah Aliyah',           teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 45, regulation: 'Permendikbud 15/2018' } },
  SMK: { tingkatMin: 10, tingkatMax: 13, label: 'Sekolah Menengah Kejuruan', teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 45, regulation: 'Permendikbud 15/2018' } },
  MAK: { tingkatMin: 10, tingkatMax: 13, label: 'Madrasah Aliyah Kejuruan',  teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 45, regulation: 'Permendikbud 15/2018' } },
};

// Default fallback jika jenjang tidak diset atau tidak dikenali
const DEFAULT_CONFIG: JenjangConfig = {
  tingkatMin: 10,
  tingkatMax: 12,
  label: 'Sekolah Menengah Atas',
  teachingLoad: { minJp: 24, maxJp: 40, jpMinutes: 45, regulation: 'Permendikbud 15/2018' },
};

export function getTeachingLoadStandard(jenjang?: string): TeachingLoadStandard {
  const key = (jenjang || '').toUpperCase();
  return (JENJANG_CONFIGS[key] || DEFAULT_CONFIG).teachingLoad;
}

export function useJenjang() {
  const { user } = useAuth();
  const tenantId = user?.tenant_id;
  const embeddedTenant: Tenant | undefined = (user as any)?.tenant;

  const { data: tenantData, isLoading } = useQuery({
    queryKey: ['my-tenant'],
    queryFn: async () => {
      const res = await getMyTenant();
      return res.data;
    },
    placeholderData: embeddedTenant,
    enabled: !!tenantId,
    staleTime: 2 * 60 * 1000,
  });

  const tenant: Tenant | undefined = tenantData || embeddedTenant;
  const rawJenjang = tenant?.jenjang || (user as any)?.tenant?.jenjang || (user as any)?.jenjang || 'SMK';
  const durasiSmk = tenant?.durasi_smk || '3_TAHUN';
  const has4TahunJurusan = Boolean((tenant as any)?.has_4_tahun_jurusan);

  const isJenjangSmk = useMemo(() => {
    const key = (rawJenjang || '').toUpperCase();
    return key === 'SMK' || key === 'MAK';
  }, [rawJenjang]);

  const config = useMemo(() => {
    const key = rawJenjang.toUpperCase();
    const base = JENJANG_CONFIGS[key] || DEFAULT_CONFIG;
    if (key === 'SMK' || key === 'MAK') {
      const max = (durasiSmk === '4_TAHUN' || has4TahunJurusan) ? 13 : 12;
      return { ...base, tingkatMax: max };
    }
    return base;
  }, [rawJenjang, durasiSmk, has4TahunJurusan]);

  const tingkatList = useMemo(() => {
    const list: number[] = [];
    for (let i = config.tingkatMin; i <= config.tingkatMax; i++) {
      list.push(i);
    }
    return list;
  }, [config]);

  const kelompokOptions = useMemo(() => {
    const key = rawJenjang.toUpperCase();
    return KELOMPOK_MAPEL_BY_JENJANG[key] || DEFAULT_KELOMPOK_OPTIONS;
  }, [rawJenjang]);

  const kurikulum = tenant?.kurikulum || 'MERDEKA';

  return {
    jenjang: rawJenjang,
    durasiSmk,
    kurikulum,
    config,
    teachingLoad: config.teachingLoad,
    tingkatList,
    kelompokOptions,
    isJenjangSmk,
    isLoading: isLoading && !tenant,
    sekolah: tenant
  };
}

export interface KelompokOption {
  value: string;
  label: string;
}

export const KELOMPOK_MAPEL_BY_JENJANG: Record<string, KelompokOption[]> = {
  SMK: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MATA PELAJARAN KEJURUAN', label: 'MAPEL KEJURUAN' },
    { value: 'MATA PELAJARAN PILIHAN', label: 'MAPEL PILIHAN' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  MAK: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MATA PELAJARAN KEJURUAN', label: 'MAPEL KEJURUAN' },
    { value: 'MATA PELAJARAN PILIHAN', label: 'MAPEL PILIHAN' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  SMA: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MATA PELAJARAN PILIHAN', label: 'MAPEL PILIHAN' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  MA: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MATA PELAJARAN PILIHAN', label: 'MAPEL PILIHAN' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  SMP: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  MTs: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  SD: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ],
  MI: [
    { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
    { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
  ]
};

export const DEFAULT_KELOMPOK_OPTIONS: KelompokOption[] = [
  { value: 'MATA PELAJARAN UMUM', label: 'MAPEL UMUM' },
  { value: 'MATA PELAJARAN PILIHAN', label: 'MAPEL PILIHAN' },
  { value: 'MUATAN LOKAL', label: 'MUATAN LOKAL' }
];
