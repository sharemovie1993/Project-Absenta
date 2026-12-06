import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import { cbtApi } from '@/api/cbt.api';
import type { CbtJadwalUjian } from '@/types/cbt.types';
import { useTahunPelajaranOptions, useSemesterOptions } from '@/components/common';
import { useCbtOperationMode, resolveEventAcademicContext } from '@/components/cbt/cbtModeHelper';
import { getServerNowMs } from '@/utils/attendance/time';

const PENGAWAS_POLL_JITTER_MS = 45000 + Math.floor(Math.random() * 15000);

export function useMyPengawasCbt(overrideGuruId?: string) {
  const user = useAuthStore((state) => state.user);
  const { activeEvent } = useCbtOperationMode();
  const { activeYear: activeTp } = useTahunPelajaranOptions();
  const { activeSemester, rawList: semRawList = [] } = useSemesterOptions();

  const { effectiveTpId, effectiveSemId } = useMemo(
    () =>
      resolveEventAcademicContext({
        activeEvent,
        activeTp,
        activeSemester,
        allSemesters: semRawList,
      }),
    [activeEvent, activeTp, activeSemester, semRawList]
  );

  const rawRole = String(
    user?.role?.name ||
      (typeof user?.role === 'string' ? user.role : (user as any)?.roleName) ||
      ''
  ).toUpperCase();
  const isSiswa = rawRole === 'SISWA';

  const effectiveGuruId = isSiswa
    ? null
    : (overrideGuruId ||
      user?.guru_profile?.id ||
      (user as any)?.guru_id ||
      (user as any)?.ptk_id ||
      user?.id ||
      null);

  const { data: myPengawasCbtData, isLoading, refetch } = useQuery<CbtJadwalUjian[]>({
    queryKey: ['my-pengawas-cbt-schedules', effectiveGuruId, effectiveTpId, effectiveSemId, activeEvent?.id],
    queryFn: async () => {
      if (!effectiveGuruId || isSiswa) return [];
      // Jika event_id aktif tersedia, scope langsung ke event_id & TP tanpa memaksakan filter semester_id sistem
      const semFilter = !activeEvent?.id && effectiveSemId ? { semester_id: effectiveSemId } : {};
      // Prioritaskan pengawas_guru_id langsung di query backend + isolasi konteks akademik & event aktif
      const res = await cbtApi
        .getJadwalList({
          limit: 500,
          pengawas_guru_id: effectiveGuruId,
          ...(effectiveTpId ? { tahun_pelajaran_id: effectiveTpId } : {}),
          ...semFilter,
          ...(activeEvent?.id ? { event_id: activeEvent.id } : {}),
        })
        .catch(() => null);
      let list = res?.items || [];

      // Fallback jika backend versi lama belum memfilter pengawas_guru_id
      if (list.length === 0) {
        const fallbackRes = await cbtApi
          .getJadwalList({
            limit: 500,
            guru_id: effectiveGuruId,
            ...(effectiveTpId ? { tahun_pelajaran_id: effectiveTpId } : {}),
            ...semFilter,
            ...(activeEvent?.id ? { event_id: activeEvent.id } : {}),
          })
          .catch(() => null);
        list = fallbackRes?.items || [];
      }

      return list.filter((item) => {
        const rawCfg = item.setting_keamanan;
        const cfg = typeof rawCfg === 'string' ? JSON.parse(rawCfg) : rawCfg;

        // Isolasi Event Aktif: abaikan sesi dari event lama (mis. SIMULASI) jika event aktif sudah berganti
        if (activeEvent?.id) {
          const schedEventId = cfg?.event_id || (item as any).BankSoal?.event_id || null;
          if (schedEventId !== activeEvent.id) return false;
        }

        // ── Meja Pengawas murni untuk tugas pengawasan orkestrasi panitia ──
        // Sesi remedial & susulan mandiri guru mapel TIDAK dimasukkan ke Meja Pengawas
        const isRemedial = Boolean(
          cfg?.is_remedial ||
          item.nama_sesi?.toUpperCase()?.includes('REMEDIAL') ||
          item.nama_sesi?.toUpperCase()?.includes('SUSULAN')
        );
        if (isRemedial) return false;

        return Boolean(
          cfg &&
            (cfg.pengawas_1_id === effectiveGuruId ||
              cfg.pengawas_2_id === effectiveGuruId ||
              cfg.proktor_id === effectiveGuruId)
        );
      });
    },
    enabled: Boolean(effectiveGuruId) && !isSiswa,
    staleTime: 30 * 1000,
    refetchInterval: PENGAWAS_POLL_JITTER_MS,
  });

  const isPengawasCbt = (myPengawasCbtData?.length ?? 0) > 0;
  const pengawasCbtActiveCount = useMemo(() => {
    if (!myPengawasCbtData || myPengawasCbtData.length === 0) return 0;
    const nowMs = getServerNowMs();
    return myPengawasCbtData.filter((j) => {
      if (j.status === 'COMPLETED' || j.status === 'ARCHIVED') return false;
      const endMs = j.tanggal_selesai ? new Date(j.tanggal_selesai).getTime() : NaN;
      // Jika waktu selesai sesi sudah lewat, jangan dihitung lagi sebagai tugas pengawasan aktif
      if (!Number.isNaN(endMs) && nowMs > endMs) return false;
      return j.status === 'ACTIVE' || j.status === 'DRAFT' || j.status === 'PAUSED';
    }).length;
  }, [myPengawasCbtData]);

  return {
    isPengawasCbt,
    pengawasCbtActiveCount,
    myPengawasCbtData: myPengawasCbtData || [],
    isLoading,
    refetch,
    effectiveGuruId,
  };
}

export default useMyPengawasCbt;
