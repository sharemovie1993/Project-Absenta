import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Leaf,
  MapPin,
  Printer,
  Recycle,
  Sprout,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { exportDataToExcel } from '@/utils/export.utils';
import { ekologiApi, type EkologiRekapRow } from '@/api/kesiswaan/ekologi.api';
import { EkologiOverviewSection } from './EkologiOverviewSection';
import { EkologiZonaInspeksiSection } from './EkologiZonaInspeksiSection';
import { EkologiBankSampahSection } from './EkologiBankSampahSection';
import { EkologiTanamanSection } from './EkologiTanamanSection';
import { EkologiKaderAksiSection } from './EkologiKaderAksiSection';
import { EkologiRekapConfigSection } from './EkologiRekapConfigSection';
import { EkologiPortfolioPrintModal } from './EkologiPortfolioPrintModal';

export type EkologiSubTabId = 'overview' | 'zona' | 'sampah' | 'tanaman' | 'kader_aksi' | 'rekap';

export interface EkologiMonitoringViewProps {
  isEmbedded?: boolean;
  lockedKelasId?: string;
  lockedKelasName?: string;
  defaultSubTab?: EkologiSubTabId;
}

const SUB_TABS: Array<{ id: EkologiSubTabId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview & PRLH', icon: BarChart3 },
  { id: 'zona', label: 'Zona & Inspeksi', icon: MapPin },
  { id: 'sampah', label: 'Bank Sampah 3R', icon: Recycle },
  { id: 'tanaman', label: 'Pohon & Kebun Asuh', icon: Sprout },
  { id: 'kader_aksi', label: 'Kader & Verifikasi Aksi', icon: Users },
  { id: 'rekap', label: 'Rekap Rapor & Pengaturan', icon: Award },
];

export const EkologiMonitoringView: React.FC<EkologiMonitoringViewProps> = ({
  isEmbedded = false,
  lockedKelasId,
  lockedKelasName,
  defaultSubTab = 'overview',
}) => {
  const [activeSubTab, setActiveSubTab] = useState<EkologiSubTabId>(defaultSubTab);
  const [isPrintOpen, setIsPrintOpen] = useState(false);

  const isReadOnlyKelas = Boolean(lockedKelasId);

  const filter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    enableKelas: !isReadOnlyKelas,
    initialKelasId: lockedKelasId || '',
  });

  const tahunPelajaranId = filter.values.tahunPelajaranId || undefined;
  const semesterId = filter.values.semesterId || undefined;
  const effectiveKelasId = lockedKelasId || filter.values.kelasId || undefined;
  const effectiveKelasLabel = lockedKelasName || filter.selectedKelasLabel || '';

  const { data: overview, isLoading: loadingOverview } = useQuery({
    queryKey: ['ekologi-overview', tahunPelajaranId, semesterId, effectiveKelasId],
    queryFn: () =>
      ekologiApi.getOverview({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        kelas_id: effectiveKelasId,
      }),
  });

  const { data: rekapData } = useQuery({
    queryKey: ['ekologi-rekap', tahunPelajaranId, semesterId, effectiveKelasId],
    queryFn: () =>
      ekologiApi.getRekap({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        kelas_id: effectiveKelasId,
      }),
    enabled: Boolean(effectiveKelasId),
  });

  const handleExportExcel = () => {
    const rows = rekapData?.rows || [];
    if (!effectiveKelasId || rows.length === 0) {
      toast.error('Pilih kelas yang memiliki data rekap untuk mengekspor Excel.');
      return;
    }
    try {
      exportDataToExcel<EkologiRekapRow>(
        rows,
        [
          { header: 'NIS', accessor: (r) => r.nis, width: 14 },
          { header: 'Nama Siswa', accessor: (r) => r.nama_siswa, width: 28 },
          { header: 'Aksi Sah', accessor: (r) => r.total_aksi_verified, width: 12 },
          { header: 'Sampah (kg)', accessor: (r) => r.total_sampah_kg, width: 14 },
          { header: 'Rata Skor Zona', accessor: (r) => r.rata_skor_zona, width: 15 },
          { header: 'Skor Tanaman', accessor: (r) => r.skor_tanaman, width: 14 },
          { header: 'Skor Akhir', accessor: (r) => r.skor_akhir, width: 12 },
          { header: 'Predikat', accessor: (r) => r.predikat, width: 10 },
          { header: 'Narasi Rapor Kokurikuler', accessor: (r) => r.deskripsi_rapor, width: 55 },
        ],
        `Rekap_Ekologi_${(effectiveKelasLabel || 'Kelas').replace(/[^a-zA-Z0-9]/g, '_')}`,
        `REKAPITULASI EKOLOGI & ADIWIYATA — ${effectiveKelasLabel || 'KELAS'}`
      );
      toast.success('File Excel Rekap Ekologi berhasil diunduh.');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengekspor Excel.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-emerald-50 via-teal-50 to-white dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-slate-900 p-4 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Leaf className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {isEmbedded && lockedKelasName
                  ? `Ekologi & Adiwiyata — ${lockedKelasName}`
                  : 'Gerakan Peduli & Berbudaya Lingkungan Hidup di Sekolah (GPBLHS)'}
              </h3>
              {overview && overview.kpi.total_aksi_pending > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('kader_aksi')}
                  className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200 text-[10.5px] font-bold cursor-pointer hover:bg-amber-200"
                >
                  {overview.kpi.total_aksi_pending} Aksi Menunggu
                </button>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Terintegrasi 6 Aspek PRLH (PermenLHK P.52/2019), Gapura Panca Waluya &amp; Rapor Kokurikuler Realtime.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportExcel}
            className="border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
            Ekspor Excel
          </Button>
          <Button
            size="sm"
            onClick={() => setIsPrintOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" />
            Cetak Portofolio PDF
          </Button>
        </div>
      </div>

      {/* Unified Academic Filter Toolbar */}
      <AcademicFilterToolbar {...filter.toolbarProps} />

      {/* Modular Sub-Tab Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.id === 'kader_aksi' && overview && overview.kpi.total_aksi_pending > 0 && (
                <span
                  className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] ${
                    isActive ? 'bg-white/20 text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  {overview.kpi.total_aksi_pending}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Section Content */}
      {activeSubTab === 'overview' && (
        <EkologiOverviewSection
          overview={overview}
          isLoading={loadingOverview}
          onJumpToAksi={() => setActiveSubTab('kader_aksi')}
        />
      )}

      {activeSubTab === 'zona' && (
        <EkologiZonaInspeksiSection
          tahunPelajaranId={tahunPelajaranId}
          semesterId={semesterId}
          kelasId={effectiveKelasId}
          kelasOptions={filter.kelasOptions}
          isReadOnlyKelas={isReadOnlyKelas}
        />
      )}

      {activeSubTab === 'sampah' && (
        <EkologiBankSampahSection
          tahunPelajaranId={tahunPelajaranId}
          semesterId={semesterId}
          kelasId={effectiveKelasId}
          kelasOptions={filter.kelasOptions}
          isReadOnlyKelas={isReadOnlyKelas}
        />
      )}

      {activeSubTab === 'tanaman' && (
        <EkologiTanamanSection
          tahunPelajaranId={tahunPelajaranId}
          kelasId={effectiveKelasId}
          kelasOptions={filter.kelasOptions}
          isReadOnlyKelas={isReadOnlyKelas}
        />
      )}

      {activeSubTab === 'kader_aksi' && (
        <EkologiKaderAksiSection
          tahunPelajaranId={tahunPelajaranId}
          semesterId={semesterId}
          kelasId={effectiveKelasId}
          kelasOptions={filter.kelasOptions}
          isReadOnlyKelas={isReadOnlyKelas}
        />
      )}

      {activeSubTab === 'rekap' && (
        <EkologiRekapConfigSection
          tahunPelajaranId={tahunPelajaranId}
          semesterId={semesterId}
          kelasId={effectiveKelasId}
          isReadOnlyKelas={isReadOnlyKelas}
        />
      )}

      {/* Modal Cetak Portofolio Adiwiyata PDF */}
      <EkologiPortfolioPrintModal
        isOpen={isPrintOpen}
        onClose={() => setIsPrintOpen(false)}
        tahunPelajaranId={tahunPelajaranId}
        semesterId={semesterId}
        kelasId={effectiveKelasId}
        kelasLabel={effectiveKelasLabel}
      />
    </div>
  );
};
