import React, { useState, useCallback, lazy, Suspense } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

const RekapKolektifView = lazy(() =>
  import('@/components/attendance/rekap/RekapKolektifView').then((m) => ({
    default: m.RekapKolektifView,
  }))
);

const HistoricalBackfillModal = lazy(() =>
  import('@/components/attendance/backfill/HistoricalBackfillModal').then((m) => ({
    default: m.HistoricalBackfillModal,
  }))
);

interface KetarunaanLaporanKelasTabProps {
  jadwalKegiatanId: string | null;
  sesiId: string | null;
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  kelasNama?: string;
  kelasList?: Array<{ value: string; label: string }>;
}

export const KetarunaanLaporanKelasTab: React.FC<KetarunaanLaporanKelasTabProps> = React.memo(({
  jadwalKegiatanId,
  tahunPelajaranId,
  semesterId,
  kelasId,
  kelasNama,
  kelasList = [],
}) => {
  const queryClient = useQueryClient();
  const [isBackfillModalOpen, setIsBackfillModalOpen] = useState(false);
  const [selectedBackfillKelasId, setSelectedBackfillKelasId] = useState<string>('');
  const [selectedBackfillKelasNama, setSelectedBackfillKelasNama] = useState<string>('');

  const handleOpenBackfill = useCallback(() => {
    setSelectedBackfillKelasId(kelasId || kelasList[0]?.value || '');
    setSelectedBackfillKelasNama(kelasNama || kelasList[0]?.label || 'Kelas');
    setIsBackfillModalOpen(true);
  }, [kelasId, kelasNama, kelasList]);

  const handleBackfillSuccess = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['rekap-bulanan-kelas-data'] });
    queryClient.invalidateQueries({ queryKey: ['rekap-semester-kelas-data'] });
    queryClient.invalidateQueries({ queryKey: ['ketarunaan-stats'] });
  }, [queryClient]);

  return (
    <div className="p-2.5 sm:p-4 space-y-3">
      <Suspense
        fallback={
          <div className="space-y-3">
            <Skeleton className="h-12 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        }
      >
        <RekapKolektifView
          hideLayout={true}
          hideScopeBanner={true}
          jenisKegiatanScope="NON_KBM"
          initialJenisKegiatan="NON_KBM"
          kelasId={kelasId || undefined}
          kelasNama={kelasNama}
          tahunPelajaranId={tahunPelajaranId}
          semesterId={semesterId}
          extraActions={
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleOpenBackfill}
              className="h-8 gap-1.5 text-xs bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold border-none shadow-2xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Backfill Rekap Ketarunaan</span>
            </Button>
          }
        />
      </Suspense>

      {isBackfillModalOpen && (
        <Suspense fallback={null}>
          <HistoricalBackfillModal
            isOpen={isBackfillModalOpen}
            onClose={() => setIsBackfillModalOpen(false)}
            kelasId={selectedBackfillKelasId || kelasId || ''}
            kelasNama={selectedBackfillKelasNama || kelasNama || 'Kelas'}
            jenisKegiatan="KETARUNAAN"
            jadwalKegiatanId={jadwalKegiatanId || undefined}
            kelasList={kelasList}
            onKelasChange={(kId, kNama) => {
              setSelectedBackfillKelasId(kId);
              setSelectedBackfillKelasNama(kNama);
            }}
            onSuccess={handleBackfillSuccess}
          />
        </Suspense>
      )}
    </div>
  );
});

KetarunaanLaporanKelasTab.displayName = 'KetarunaanLaporanKelasTab';
