import React, { Suspense, lazy, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, ClipboardCheck } from 'lucide-react';
import { Loader } from '@/components/ui';
import { HubStatusStrip } from '@/components/ui/hub';
import { useAuthStore } from '@/store/authStore';
import { useGuruMe } from '@/hooks/useGuruMe';
import { WalasBiodataAnalyticsPanel } from './WalasBiodataAnalyticsPanel';
import type { WalasDashboardData } from '../types';

// Code-splitting heavy universal view to reduce initial tab bundle (Pilar 21B & TBT Optimization)
const SiswaView = lazy(() =>
  import('@/components/academic/siswa/SiswaView').then((m) => ({ default: m.SiswaView }))
);

export interface WalasSiswaTabProps {
  kelasId?: string;
  kelasNama?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  data?: WalasDashboardData;
}

/**
 * WalasSiswaTab - Mode Fokus Penuh ke Data Siswa Rombel
 * Menampilkan Mini Analytic Card 1-baris langsung di bawah navigasi, diikuti filter & direktori data siswa.
 */
export const WalasSiswaTab: React.FC<WalasSiswaTabProps> = React.memo(({
  kelasId,
  kelasNama,
  tahunPelajaranId,
  semesterId,
  data,
}) => {
  const kelasInfo = data?.kelasInfo;
  const { user } = useAuthStore();
  const { guruProfile } = useGuruMe();
  const [searchParams] = useSearchParams();
  const viewParam = searchParams.get('view');
  const [activeMode, setActiveMode] = useState<'directory' | 'biodata-analytics'>(() =>
    viewParam === 'biodata-analytics' ? 'biodata-analytics' : 'directory'
  );

  useEffect(() => {
    if (viewParam === 'biodata-analytics') {
      setActiveMode('biodata-analytics');
    } else if (viewParam === 'directory') {
      setActiveMode('directory');
    }
  }, [viewParam]);

  const waliKelasNama =
    kelasInfo?.waliKelas?.nama ||
    guruProfile?.nama_lengkap ||
    guruProfile?.nama ||
    (user as any)?.name ||
    'Wali Kelas';

  return (
    <div className="space-y-3 w-full max-w-full min-w-0">
      {/* Mini Analytic Card 1 Baris (Shopee-Grade Hairline Divider) */}
      <HubStatusStrip
        items={[
          {
            id: 'total',
            title: `${kelasInfo?.totalSiswa || 0} Siswa`,
            subtitle: 'Terdaftar',
          },
          {
            id: 'laki',
            title: `${kelasInfo?.totalLaki || 0} L`,
            subtitle: 'Laki-laki',
            className: 'text-indigo-600 dark:text-indigo-400',
          },
          {
            id: 'perempuan',
            title: `${kelasInfo?.totalPerempuan || 0} P`,
            subtitle: 'Perempuan',
            className: 'text-pink-600 dark:text-pink-400',
          },
          {
            id: 'status',
            title: '100% Aktif',
            subtitle: 'Status Rombel',
            className: 'text-emerald-600 dark:text-emerald-400',
          },
        ]}
      />

      {/* Mode Switcher: Direktori Siswa vs Analitik Kelengkapan Biodata */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-850 rounded-2xl border border-slate-200/80 dark:border-slate-800 w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveMode('directory')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeMode === 'directory'
              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Data Siswa Rombel</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveMode('biodata-analytics')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeMode === 'biodata-analytics'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>Analitik Biodata &amp; Kirim WA</span>
        </button>
      </div>

      {activeMode === 'biodata-analytics' ? (
        <WalasBiodataAnalyticsPanel
          kelasId={kelasId || kelasInfo?.id}
          kelasNama={kelasNama || kelasInfo?.nama_kelas}
          waliKelasNama={waliKelasNama}
        />
      ) : (
        <Suspense fallback={<div className="p-12 flex justify-center"><Loader size="lg" /></div>}>
          <SiswaView
            hideLayout
            hideHeaderStats
            hideScopeBanner
            roleScope="walas"
            canEdit={true}
            kelasId={kelasId}
            kelasNama={kelasNama}
            tahunPelajaranId={tahunPelajaranId}
            semesterId={semesterId}
          />
        </Suspense>
      )}
    </div>
  );
});

WalasSiswaTab.displayName = 'WalasSiswaTab';
