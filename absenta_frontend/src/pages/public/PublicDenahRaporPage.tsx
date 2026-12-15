import React, { useState, useMemo, lazy, Suspense } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Search, Building2, RefreshCw } from 'lucide-react';
import api from '@/lib/axiosInstance';
import { Loader } from '@/components/ui/Loader';
import { Input } from '@/components/ui/Input';
import type { DenahSpasial } from '@/types/spasial.types';

const DenahSpasialView = lazy(() =>
  import('@/components/spasial/DenahSpasialView').then((m) => ({ default: m.DenahSpasialView }))
);

interface PublicEcosystemResponse {
  success?: boolean;
  data?: {
    denahSpasial?: DenahSpasial[];
  };
  denahSpasial?: DenahSpasial[];
}

export const PublicDenahRaporPage: React.FC = () => {
  const { tenantSlug } = useParams<{ tenantSlug?: string }>();
  const [searchKelas, setSearchKelas] = useState('');

  const { data: denahList = [], isLoading, isError, refetch } = useQuery<DenahSpasial[]>({
    queryKey: ['public-denah-rapor', tenantSlug || 'default'],
    queryFn: async () => {
      const endpoint = tenantSlug
        ? `/public-portal/${encodeURIComponent(tenantSlug)}/ecosystem`
        : '/public-portal/ecosystem';
      const res = await api.get<PublicEcosystemResponse>(endpoint);
      const rawList = res.data?.data?.denahSpasial || res.data?.denahSpasial || [];
      const eventRapor = rawList.filter((d) => d.tipe === 'EVENT_RAPOR');
      return eventRapor.length > 0 ? eventRapor : rawList;
    },
    staleTime: 2 * 60 * 1000,
  });

  const matchedKelasQuery = useMemo(() => {
    const q = searchKelas.trim();
    return q.length >= 2 ? q : null;
  }, [searchKelas]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-3 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header Publik Denah Rapor */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-600 text-white shrink-0">
              <MapPin size={20} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                Denah Lokasi Pembagian Rapor &amp; Peta Sekolah
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ketik nama kelas (misal: <span className="font-mono font-bold">X TJKT 1</span> atau{' '}
                <span className="font-mono font-bold">XI RPL</span>) untuk menyorot posisi ruangan pada denah.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-80 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
            <Search size={16} className="text-slate-400 shrink-0" />
            <Input
              aria-label="Cari kelas pada denah"
              placeholder="Cari kelas / nama ruang..."
              value={searchKelas}
              onChange={(e) => setSearchKelas(e.target.value)}
              className="border-none shadow-none bg-transparent focus-visible:ring-0 text-xs p-0 h-auto"
            />
          </div>
        </div>

        {/* Konten Denah */}
        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <Loader size="lg" />
            <span className="text-xs font-semibold text-slate-500">Memuat denah sekolah...</span>
          </div>
        ) : isError ? (
          <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-sm font-bold">Gagal memuat denah publik sekolah</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
            >
              <RefreshCw size={14} />
              Muat Ulang
            </button>
          </div>
        ) : denahList.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
            <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Denah Belum Tersedia
            </p>
            <p className="text-xs text-slate-500">
              Sekolah belum mempublikasikan denah lokasi pembagian rapor.
            </p>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs h-[72vh] min-h-[460px] max-h-[800px]">
            <Suspense
              fallback={
                <div className="py-20 flex flex-col items-center justify-center gap-3">
                  <Loader size="md" />
                  <span className="text-xs font-medium text-slate-500">Menyiapkan peta denah...</span>
                </div>
              }
            >
              <DenahSpasialView
                hideLayout={true}
                readOnly={true}
                initialDenahList={denahList}
                highlightKelasNama={matchedKelasQuery}
                eventName="Denah Pembagian Rapor"
              />
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
};

export default PublicDenahRaporPage;
