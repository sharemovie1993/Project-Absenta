import React, { useMemo, useState, useCallback, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SectionCard } from '../../ui';
import { Modal } from '../../ui/Modal';
import { MethodPickerModal } from '../../common/MethodPickerModal';
import GuruMapelList from '../../academic/guru-mapel/GuruMapelList';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { AcademicPageLayout } from '../../academic/AcademicPageLayout';
import { getAcademicStats } from '../../../api/academic-stats.api';
import { listGuruMapel, importGuruMapelFromExcel, syncGuruMapelFromJadwal, clearGuruMapelByContext } from '../../../api/kurikulum/guru-mapel.api';
import { guruApi, mapelApi } from '../../../api/academic.api';
import { Users, BookOpen, GraduationCap, Download, Upload, FileText, Sparkles, Layers, Printer, RefreshCw, Trash2, ArrowRightLeft } from 'lucide-react';
import useConfirm from '../../../hooks/useConfirm';
import { exportDataToExcel } from '../../../utils/export.utils';
import { generateAdvancedTemplate } from '../../../utils/excel-advanced.utils';
import toast from 'react-hot-toast';
import type { GuruMapel } from '../../../types/academic';
import { Loader } from '../../ui/Loader';
import { BebanMengajarPrintModal } from './BebanMengajarPrintModal';
import { AcademicFilterToolbar, useAcademicFilter } from '../../common/academic-filter';

// Lazy load Modal dan Komponen Berat
const GuruMapelForm = lazy(() => import('../../academic/guru-mapel/GuruMapelForm').then(module => ({ default: module.default })));
const GuruMapelWizardForm = lazy(() => import('../../academic/guru-mapel/GuruMapelWizardForm').then(module => ({ default: module.GuruMapelWizardForm })));
const ExcelImportModal = lazy(() => import('../../academic/shared/ExcelImportModal').then(module => ({ default: module.ExcelImportModal })));
const GuruTimeOffModal = lazy(() => import('../../academic/guru-mapel/GuruTimeOffModal').then(module => ({ default: module.GuruTimeOffModal })));
const SlotRemapPanel = lazy(() => import('../../academic/guru-mapel/SlotRemapPanel').then(module => ({ default: module.SlotRemapPanel })));

export interface UniversalGuruMapelViewProps {
  hideLayout?: boolean;
  isModal?: boolean;
  readOnly?: boolean;
  propGuruId?: string;
  propTahunPelajaranId?: string;
  propSemesterId?: string;
}

export const GuruMapelView: React.FC<UniversalGuruMapelViewProps> = ({
  hideLayout = false,
  isModal = false,
  readOnly = false,
  propGuruId,
  propTahunPelajaranId,
  propSemesterId,
}) => {
  const { can, isAuthenticated } = useCapabilities();
  const authLoading = !isAuthenticated;
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [timeOffGuruId, setTimeOffGuruId] = useState<string | null>(null);
  const [timeOffGuruName, setTimeOffGuruName] = useState<string>('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isSlotRemapOpen, setIsSlotRemapOpen] = useState(false);
  const confirm = useConfirm();

  // Academic Filter SSOT saat berdiri sebagai standalone page
  const academicFilter = useAcademicFilter({
    enableTp: !hideLayout,
    enableSemester: !hideLayout,
    initialTpId: propTahunPelajaranId,
    initialSemesterId: propSemesterId,
  });

  const effectiveTpId = propTahunPelajaranId || academicFilter.values.tahunPelajaranId;
  const effectiveSemesterId = propSemesterId || academicFilter.values.semesterId;

  const handleSyncFromJadwal = useCallback(async () => {
    try {
      setIsSyncing(true);
      const res = await syncGuruMapelFromJadwal({ tahun_pelajaran_id: effectiveTpId });
      toast.success(res.message || 'Sinkronisasi berhasil.');
      setRefreshTrigger(prev => prev + 1);
    } catch (e: any) {
      toast.error(e.message || 'Gagal menyinkronkan penugasan dari jadwal KBM.');
    } finally {
      setIsSyncing(false);
    }
  }, [effectiveTpId]);

  const handleClearPlotting = useCallback(async () => {
    if (!effectiveTpId) {
      toast.error('Pilih Tahun Pelajaran terlebih dahulu pada filter.');
      return;
    }

    try {
      const ok = await confirm({
        title: 'Konfirmasi Kosongkan Ploting Guru Mapel',
        description: (
          <div className="space-y-4">
            <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl flex items-start gap-3">
              <div className="bg-rose-100 dark:bg-rose-900/60 p-2 rounded-xl text-rose-600 dark:text-rose-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-black text-rose-900 dark:text-rose-200 uppercase tracking-tight">
                  Tindakan Destruktif: Reset Ploting Mengajar
                </p>
                <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                  Apakah Anda yakin ingin mengosongkan seluruh ploting penugasan guru mapel untuk{' '}
                  <strong>konteks akademik tahun pelajaran aktif</strong>?
                </p>
                <p className="text-[11px] text-rose-600/90 dark:text-rose-400">
                  Seluruh penugasan guru-mapel dan konfigurasi unit pengajaran terkait pada tahun pelajaran ini akan dihapus.
                </p>
              </div>
            </div>
          </div>
        ),
        confirmText: 'Ya, Kosongkan Ploting',
        cancelText: 'Batal',
        style: 'danger',
        withProgress: true,
        progressLabel: 'Mengosongkan ploting guru mapel...',
      });

      if (!ok) return;

      setIsClearing(true);
      const res = await clearGuruMapelByContext({
        tahun_pelajaran_id: effectiveTpId,
      });

      if (res?.success) {
        toast.success(res.message || 'Ploting guru mapel berhasil dikosongkan.');
        setRefreshTrigger(prev => prev + 1);
      } else {
        toast.error(res?.message || 'Gagal mengosongkan ploting.');
      }
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Gagal mengosongkan ploting.');
    } finally {
      setIsClearing(false);
      confirm.setLoading(false);
    }
  }, [effectiveTpId, confirm]);

  const handleOpenTimeOff = useCallback((guruId: string, guruName?: string) => {
    setTimeOffGuruId(guruId);
    setTimeOffGuruName(guruName || 'Guru');
  }, []);

  const handleCloseTimeOff = useCallback(() => {
    setTimeOffGuruId(null);
    setTimeOffGuruName('');
  }, []);

  const handleSelectionOpen = useCallback(() => setSelectionOpen(true), []);
  const handleSelectionClose = useCallback(() => setSelectionOpen(false), []);

  const handleWizardOpen = useCallback(() => setWizardOpen(true), []);
  const handleWizardClose = useCallback(() => setWizardOpen(false), []);
  const handleWizardSuccess = useCallback(() => { 
    setWizardOpen(false); 
    setRefreshTrigger(prev => prev + 1); 
  }, []);

  const canView = useMemo(() => can('academic.teaching.view'), [can]);
  const canManage = useMemo(() => !readOnly && can('academic.teaching.manage'), [readOnly, can]);

  const { data: statsRes, isLoading: isLoadingStats } = useQuery({
    queryKey: ['academic-stats', canView, refreshTrigger],
    queryFn: () => getAcademicStats(),
    enabled: canView && !hideLayout,
    staleTime: 10 * 60 * 1000,
  });
  const stats = statsRes?.data || null;

  const academicStats = useMemo(() => [
    { title: "Total Guru", value: stats?.total_guru || 0, icon: <Users size={14} />, gradient: "from-blue-500 to-indigo-600" },
    { title: "Total Mapel", value: stats?.total_mapel || 0, icon: <BookOpen size={14} />, gradient: "from-emerald-500 to-teal-600" },
    { title: "Total Siswa", value: stats?.total_siswa || 0, icon: <GraduationCap size={14} />, gradient: "from-purple-500 to-pink-600" }
  ], [stats]);

  const handleSuccess = useCallback(() => { 
    setCreateOpen(false); 
    setRefreshTrigger(prev => prev + 1); 
  }, []);

  const handleCreateOpen = useCallback(() => setCreateOpen(true), []);
  const handleCreateClose = useCallback(() => setCreateOpen(false), []);
  
  const handleImportOpen = useCallback(() => setIsImportOpen(true), []);
  const handleImportClose = useCallback(() => setIsImportOpen(false), []);
  
  const handleImportSuccess = useCallback(() => { 
    setIsImportOpen(false); 
    setRefreshTrigger(prev => prev + 1); 
  }, []);

  const handleExport = useCallback(async () => {
    try {
      setIsExporting(true);
      const res = await listGuruMapel();
      exportDataToExcel<GuruMapel>(
        res.data,
        [
          { header: 'Nama Guru', accessor: (row: GuruMapel) => row.Guru?.nama_guru || '', width: 30 },
          { header: 'Mata Pelajaran', accessor: (row: GuruMapel) => row.Mapel?.nama_mapel || '', width: 30 },
          { header: 'Kode Mapel', accessor: (row: GuruMapel) => row.Mapel?.kode_mapel || '', width: 15 }
        ],
        'daftar_guru_pengampu'
      );
      toast.success('Data berhasil diekspor.');
    } catch {
      toast.error('Gagal mengekspor data.');
    } finally {
      setIsExporting(false);
    }
  }, []);

  const handleExcelLayoutDownload = useCallback(async () => {
    try {
      toast('Menyiapkan referensi data...', { icon: 'ℹ️' });
      const [gurusRes, mapelsRes] = await Promise.all([
        guruApi.getAll({ limit: 1000, jenis_ptk: 'PENDIDIK' } as any),
        mapelApi.getAll({ limit: 1000 })
      ]);

      const guruNames = (gurusRes.data || [])?.map(g => g?.nama_guru).filter(Boolean) as string[];
      const mapelNames = (mapelsRes.data || [])?.map(m => m?.nama_mapel).filter(Boolean) as string[];

      await generateAdvancedTemplate(
        [
          { header: 'Nama Guru', key: 'nama_guru', width: 35, required: true, dropdown: { refKey: 'gurus' } },
          { header: 'Nama Mata Pelajaran', key: 'nama_mapel', width: 35, required: true, dropdown: { refKey: 'mapels' } }
        ],
        {
          fileName: 'template_impor_guru_mapel',
          instructions: [
            'Pilih Nama Guru dan Nama Mata Pelajaran dari dropdown yang tersedia.',
            'Jangan mengubah atau menambah data di luar pilihan dropdown untuk menghindari error.',
            'Kolom berwarna Kuning Emas wajib diisi.'
          ],
          referenceData: {
            gurus: guruNames,
            mapels: mapelNames
          }
        }
      );
      toast.success('Template cerdas berhasil diunduh.');
    } catch {
      toast.error('Gagal mengunduh template.');
    }
  }, []);

  const breadcrumbs = useMemo(() => [
    { label: 'Akademik' },
    { label: 'Guru Pengampu' },
  ], []);

  const content = (
    <div className="space-y-4">
      {!hideLayout && (
        <div className="mb-2">
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="plain"
          />
        </div>
      )}

      <SectionCard
        fullWidth
        noPadding
        actions={
          <div className="flex flex-wrap items-center gap-2 px-4 py-2">
            <button
              onClick={() => setIsPrintModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-900 transition-colors shadow-sm"
              title="Cetak Lampiran SK Beban Mengajar Guru (24-40 JP)"
            >
              <Printer size={14} />
              Cetak SK Beban Mengajar
            </button>
            <Link
              to="/kurikulum/jadwal-kontrak-kbm"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-900 transition-colors shadow-sm"
            >
              <Layers size={14} />
              Jadwal Kontrak KBM
            </Link>
            <button
              onClick={handleExport}
              disabled={isExporting}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <Download size={14} />
              {isExporting ? 'Exporting...' : 'Export Excel'}
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => setIsSlotRemapOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 dark:bg-violet-950/60 dark:border-violet-800 dark:text-violet-300 dark:hover:bg-violet-900 transition-colors shadow-sm cursor-pointer"
                title="Atur ulang pemetaan slot SUM 1..6 untuk mapel Team Teaching dan pindahkan nilainya"
              >
                <ArrowRightLeft size={14} />
                Pemetaan Slot Nilai
              </button>
            )}
            {canManage && (
              <button
                onClick={handleSyncFromJadwal}
                disabled={isSyncing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-900 transition-colors shadow-sm disabled:opacity-50"
                title="Sinkronkan penugasan guru secara otomatis dari Jadwal KBM"
              >
                <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
                {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan dari Jadwal KBM'}
              </button>
            )}
            {canManage && (
              <button
                onClick={handleClearPlotting}
                disabled={isClearing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 dark:bg-rose-950/60 dark:border-rose-900/40 dark:text-rose-300 dark:hover:bg-rose-900 transition-colors shadow-sm disabled:opacity-50"
                title="Kosongkan seluruh data ploting penugasan guru mapel untuk konteks akademik aktif"
              >
                <Trash2 size={14} className={isClearing ? 'animate-spin' : ''} />
                {isClearing ? 'Mengosongkan...' : 'Kosongkan Ploting'}
              </button>
            )}
            {canManage && (
              <button
                onClick={handleImportOpen}
                className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
              >
                <Upload size={14} />
                Import
              </button>
            )}
          </div>
        }
      >
        <GuruMapelList 
          onAdd={canManage ? handleSelectionOpen : undefined} 
          onAddWizard={canManage ? handleWizardOpen : undefined} 
          onOpenTimeOff={canManage ? handleOpenTimeOff : undefined}
          refreshTrigger={refreshTrigger}
          propTahunPelajaranId={effectiveTpId}
        />
      </SectionCard>

      <MethodPickerModal
        isOpen={selectionOpen}
        onClose={handleSelectionClose}
        title="Pilih Metode Tambah Pengampu"
        options={[
          {
            id: 'manual',
            title: 'Tambah Manual',
            description: 'Tentukan guru pengampu dan mata pelajaran secara manual satu per satu.',
            icon: FileText,
            actionLabel: 'Mulai Mengisi',
            colorScheme: 'blue',
            onClick: () => {
              handleSelectionClose();
              handleCreateOpen();
            }
          },
          {
            id: 'wizard',
            title: 'Gunakan Wizard',
            description: 'Tentukan guru pengampu untuk banyak mata pelajaran sekaligus dengan langkah demi langkah (Wizard).',
            icon: Sparkles,
            actionLabel: 'Mulai Wizard',
            colorScheme: 'violet',
            onClick: () => {
              handleSelectionClose();
              handleWizardOpen();
            }
          }
        ]}
      />

      <Suspense fallback={<div className="flex justify-center items-center p-8"><Loader size="lg" /></div>}>
        <Modal 
          isOpen={createOpen} 
          onClose={handleCreateClose} 
          title="Tambah Pengampu Guru-Mapel" 
          size="md"
          className="overflow-visible"
          contentClassName="overflow-visible !max-h-none"
        >
          <GuruMapelForm onSuccess={handleSuccess} onCancel={handleCreateClose} />
        </Modal>

        <Modal 
          isOpen={wizardOpen} 
          onClose={handleWizardClose} 
          title="Tambah Pengampu via Wizard (Bulk)" 
          size="md"
        >
          <GuruMapelWizardForm onSuccess={handleWizardSuccess} onCancel={handleWizardClose} />
        </Modal>

        <GuruTimeOffModal
          isOpen={!!timeOffGuruId}
          onClose={handleCloseTimeOff}
          guruId={timeOffGuruId}
          guruName={timeOffGuruName}
          onSuccess={() => setRefreshTrigger(prev => prev + 1)}
        />

        <ExcelImportModal
          isOpen={isImportOpen}
          onClose={handleImportClose}
          onSuccess={handleImportSuccess}
          onImport={importGuruMapelFromExcel}
          title="Import Pengampu Guru-Mapel"
          templateName="template_impor_guru_mapel.xlsx"
          onDownloadTemplate={handleExcelLayoutDownload}
          description="Gunakan fitur ini untuk mengalokasikan beban mengajar guru secara massal."
        />

        <BebanMengajarPrintModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
        />

        <Modal
          isOpen={isSlotRemapOpen}
          onClose={() => setIsSlotRemapOpen(false)}
          title="Pemetaan Slot Nilai (Team Teaching)"
          size="xl"
        >
          <SlotRemapPanel
            tahunPelajaranId={effectiveTpId}
            semesterId={effectiveSemesterId}
            showPolicyToggle={true}
          />
        </Modal>
      </Suspense>
    </div>
  );

  if (hideLayout) {
    return content;
  }

  return (
    <AcademicPageLayout
      title="Guru Pengampu & Beban Mengajar"
      description="Tentukan guru pengajar untuk setiap pelajaran di kelas serta pantau pemenuhan beban 24-40 JP."
      breadcrumbs={breadcrumbs}
      canView={canView}
      isLoading={authLoading}
      stats={academicStats}
      isLoadingStats={isLoadingStats}
      hardeningModuleKey="gurumapelpage"
      instruction={{
        title: "Pemetaan Guru Mapel",
        description: (
          <div className="space-y-2">
            <p>Menghubungkan guru pengampu dengan mata pelajaran yang mereka ajar di masing-masing kelas. Data ini penting agar guru dapat mengisi jurnal mengajar dan mencetak SK Beban Mengajar.</p>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-slate-500">
              <p><strong>Fungsi:</strong> Menugaskan guru pengajar ke mata pelajaran kelas.</p>
              <p><strong>Waktu Penggunaan:</strong> Setiap awal semester atau tahun ajaran baru.</p>
            </div>
          </div>
        ),
        items: [
          { text: "Tentukan guru mana yang mengajar mata pelajaran tertentu." },
          { text: "Cetak Lampiran SK Beban Mengajar untuk SK Pembagian Tugas Mengajar." }
        ]
      }}
    >
      {content}
    </AcademicPageLayout>
  );
};
