import React, { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, UserCheck, Building2, RefreshCw } from 'lucide-react';
import { getStudentDenahRapor } from '../../../api/parent.api';
import { Loader } from '@/components/ui/Loader';

const DenahSpasialView = lazy(() =>
  import('@/components/spasial/DenahSpasialView').then((m) => ({ default: m.DenahSpasialView }))
);

interface ParentDenahRaporTabProps {
  siswaId: string;
  studentName?: string;
}

export const ParentDenahRaporTab: React.FC<ParentDenahRaporTabProps> = ({
  siswaId,
  studentName,
}) => {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-denah-rapor', siswaId],
    queryFn: () => getStudentDenahRapor(siswaId),
    enabled: Boolean(siswaId),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  });

  if (isLoading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800">
        <Loader size="md" />
        <span className="text-xs font-semibold text-slate-500">Memuat denah lokasi pembagian rapor...</span>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
        <MapPin className="w-10 h-10 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
          Gagal memuat denah lokasi pembagian rapor
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
        >
          <RefreshCw size={14} />
          Coba Lagi
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Info Ringkas Lokasi Pembagian Rapor Anak */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-indigo-50 via-white to-blue-50 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-600 text-white shrink-0 shadow-xs">
            <MapPin size={20} />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                Denah Lokasi Pembagian Rapor
              </h2>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                {data.has_event_rapor ? 'Event Pembagian Rapor' : 'Denah Sekolah'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Ananda <span className="font-bold">{data.siswa.nama_siswa || studentName}</span> &bull; Kelas{' '}
              <span className="font-bold text-indigo-700 dark:text-indigo-300">
                {data.siswa.nama_kelas || '-'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 bg-white/90 dark:bg-slate-800/80 px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 shrink-0">
          <UserCheck size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="text-xs">
            <span className="text-[10px] text-slate-400 uppercase font-bold block">Wali Kelas</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">{data.wali_kelas.nama}</span>
          </div>
        </div>
      </div>

      {/* Kanvas Denah Interaktif */}
      {data.denah_list.length === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-2">
          <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Denah Sekolah Belum Dipublikasikan
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Silakan hubungi Wali Kelas ({data.wali_kelas.nama}) untuk informasi lokasi ruang pembagian rapor kelas {data.siswa.nama_kelas || ''}.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs min-h-[540px]">
          <Suspense
            fallback={
              <div className="py-20 flex flex-col items-center justify-center gap-3">
                <Loader size="md" />
                <span className="text-xs font-medium text-slate-500">Menyiapkan peta denah interaktif...</span>
              </div>
            }
          >
            <DenahSpasialView
              hideLayout={true}
              readOnly={true}
              initialDenahList={data.denah_list}
              highlightKelasId={data.siswa.kelas_id}
              highlightKelasNama={data.siswa.nama_kelas}
              eventName="Denah Lokasi Pembagian Rapor"
            />
          </Suspense>
        </div>
      )}
    </div>
  );
};

export default ParentDenahRaporTab;
