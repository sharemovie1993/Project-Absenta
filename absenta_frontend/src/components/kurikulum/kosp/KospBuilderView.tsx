import React, { lazy, Suspense, useEffect, useMemo } from 'react';
import {
  FileText,
  Layers,
  CheckCircle2,
  Building2,
  BookOpen,
  Sparkles,
  Calendar,
  ChevronRight,
  Settings2,
  Users,
  Printer,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { Loader } from '@/components/ui/Loader';
import { TahunPelajaranSelect } from '@/components/common';
import { useKospBuilderState } from '@/hooks/kurikulum/useKospBuilderState';
import { useCapabilities } from '@/hooks/useCapabilities';
import { cn } from '@/lib/utils';

const KospMetaConfigModal = lazy(() =>
  import('@/components/kurikulum/kosp/KospMetaConfigModal').then((m) => ({
    default: m.KospMetaConfigModal,
  }))
);
const KospNarrativeFormModal = lazy(() =>
  import('@/components/kurikulum/kosp/KospNarrativeFormModal').then((m) => ({
    default: m.KospNarrativeFormModal,
  }))
);
const KospPrintModal = lazy(() => import('@/components/kurikulum/kosp/KospPrintModal'));

export interface UniversalKospBuilderViewProps {
  tahunPelajaranId?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  autoOpenPrint?: boolean;
  onClose?: () => void;
}

export const KospBuilderView: React.FC<UniversalKospBuilderViewProps> = React.memo(
  ({
    tahunPelajaranId,
    isModal = false,
    hideLayout = false,
    readOnly = false,
    autoOpenPrint = false,
  }) => {
    const { isKurikulum, isKepsek, isAdmin, can } = useCapabilities();
    const canManageKosp =
      !readOnly && (isAdmin || isKurikulum || isKepsek || can('academic.manage.academic'));
    const [narrativeSection, setNarrativeSection] = React.useState<'bab1' | 'bab2' | 'bab35'>('bab1');
    const [isPrintModalOpen, setIsPrintModalOpen] = React.useState<boolean>(false);
    const [printChapterIndex, setPrintChapterIndex] = React.useState<number | 'ALL'>('ALL');

    const {
      selectedTahunId,
      setSelectedTahunId,
      selectedTahunNama,
      jurusanList,
      sekolahInfo,
      isEditorOpen,
      setIsEditorOpen,
      isMetaModalOpen,
      setIsMetaModalOpen,
      metaConfigData,
      narrativeData,
      compiledPages,
      isSaving,
      handleSaveNarasi,
      handleSaveMetaConfig,
      namaKepalaSekolah,
      nipKepalaSekolah,
      wakasekKurikulum,
      nipWakasekKurikulum,
      mappingAllData,
      mappingAllDataCount,
      kalenderEvents,
      shiftJamPelajaran,
      treeData,
    } = useKospBuilderState();

    useEffect(() => {
      if (tahunPelajaranId && tahunPelajaranId !== selectedTahunId) {
        setSelectedTahunId(tahunPelajaranId);
      }
    }, [tahunPelajaranId, selectedTahunId, setSelectedTahunId]);

    useEffect(() => {
      if (autoOpenPrint && compiledPages.length > 0) {
        setPrintChapterIndex('ALL');
        setIsPrintModalOpen(true);
      }
    }, [autoOpenPrint, compiledPages.length]);

    const breadcrumbs = useMemo(() => [{ label: 'Kurikulum' }, { label: 'Generator KOSP' }], []);

    const handleOpenChapterAction = (idx: number, label: string) => {
      if (/bab\s*i\b/i.test(label) && !/bab\s*ii/i.test(label) && canManageKosp) {
        setNarrativeSection('bab1');
        setIsEditorOpen(true);
      } else if (/bab\s*ii\b/i.test(label) && !/bab\s*iii/i.test(label) && canManageKosp) {
        setNarrativeSection('bab2');
        setIsEditorOpen(true);
      } else if (/bab\s*(iii|iv|v)\b/i.test(label) && canManageKosp) {
        setNarrativeSection('bab35');
        setIsEditorOpen(true);
      } else if (/sk\s+tim/i.test(label) && canManageKosp) {
        setIsMetaModalOpen(true);
      } else {
        setPrintChapterIndex(idx);
        setIsPrintModalOpen(true);
      }
    };

    const innerContent = (
      <div className={cn('space-y-6 animate-in fade-in duration-300', isModal ? 'pb-4' : 'pb-20')}>
        {/* Top Control Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <FileText size={24} />
            </div>
            <div>
              <h2 className="text-lg font-black text-gray-900 dark:text-white uppercase tracking-tight">
                Dokumen KOSP TP {selectedTahunNama}
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                Patuh Kepmendikbudristek No. 262/M/2022
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
              <Calendar size={15} className="text-gray-400" />
              <span className="text-xs font-bold text-gray-500">Tahun Pelajaran:</span>
              <TahunPelajaranSelect
                value={selectedTahunId}
                onValueChange={setSelectedTahunId}
                placeholder="Pilih Tahun..."
                className="bg-transparent border-none text-xs font-black focus:ring-0 cursor-pointer min-w-[145px] max-w-full [&>button]:bg-transparent [&>button]:border-none [&>button]:focus:ring-0"
              />
            </div>

            {canManageKosp && (
              <Button
                variant="outline"
                onClick={() => setIsMetaModalOpen(true)}
                className="rounded-xl flex items-center gap-2 border-slate-300 dark:border-slate-700 text-xs font-bold h-11"
              >
                <Settings2 size={16} className="text-blue-600 dark:text-blue-400" />
                Pengaturan SK &amp; Tim Penyusun
              </Button>
            )}

            <Button
              variant="outline"
              onClick={() => {
                setPrintChapterIndex('ALL');
                setIsPrintModalOpen(true);
              }}
              className="rounded-xl flex items-center gap-2 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 hover:bg-emerald-100/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold h-11 px-4"
            >
              <Printer size={16} />
              Cetak / PDF KOSP
            </Button>

            {canManageKosp && (
              <Button
                onClick={() => {
                  setNarrativeSection('bab1');
                  setIsEditorOpen(true);
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-2 px-4 h-11 text-xs"
              >
                <Sparkles size={15} />
                Edit Narasi KOSP
                <ChevronRight size={15} />
              </Button>
            )}
          </div>
        </div>

        {/* Informational Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="p-6 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/30 dark:from-indigo-950/20 dark:via-slate-900 dark:to-purple-950/10 border-indigo-100 dark:border-indigo-900/50 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 text-indigo-200 dark:text-indigo-900/30">
              <Building2 size={80} strokeWidth={1} />
            </div>
            <div className="relative z-10 space-y-3">
              <Badge
                variant="outline"
                className="bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border-indigo-200"
              >
                Profil Satuan Pendidikan
              </Badge>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                {sekolahInfo?.nama || 'Satuan Pendidikan'}
              </h3>
              <div className="space-y-1 text-xs text-gray-600 dark:text-gray-400">
                <p>
                  <strong>Kepala Sekolah:</strong> {namaKepalaSekolah}
                </p>
                <p>
                  <strong>Wakasek Kurikulum:</strong> {wakasekKurikulum}
                </p>
                <p>
                  <strong>Visi/Misi:</strong>{' '}
                  {narrativeData.visi.trim() && narrativeData.misi.trim() ? 'Lengkap' : 'Belum diisi'} •{' '}
                  <strong>Karakteristik:</strong> {narrativeData.karakteristik.trim() ? 'Ada' : 'Belum diisi'}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 bg-gradient-to-br from-emerald-50/50 via-white to-teal-50/30 dark:from-emerald-950/20 dark:via-slate-900 dark:to-teal-950/10 border-emerald-100 dark:border-emerald-900/50 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 text-emerald-200 dark:text-emerald-900/30">
              <BookOpen size={80} strokeWidth={1} />
            </div>
            <div className="relative z-10 space-y-3">
              <Badge
                variant="outline"
                className="bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-200"
              >
                Agregasi Data Struktur Kurikulum
              </Badge>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {jurusanList?.length || 0}
                </span>
                <span className="text-sm font-bold text-gray-700 dark:text-gray-300">
                  Jurusan Terkoneksi
                </span>
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Menghubungkan {mappingAllDataCount} entri mata pelajaran live untuk seluruh
                konsentrasi keahlian.
              </p>
            </div>
          </Card>

          <Card className="p-6 bg-gradient-to-br from-blue-50/50 via-white to-cyan-50/30 dark:from-blue-950/20 dark:via-slate-900 dark:to-cyan-950/10 border-blue-100 dark:border-blue-900/50 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 text-blue-200 dark:text-blue-900/30">
              <Users size={80} strokeWidth={1} />
            </div>
            <div className="relative z-10 space-y-3">
              <Badge
                variant="outline"
                className="bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 border-blue-200"
              >
                Legalitas SK &amp; Tim Penyusun
              </Badge>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-blue-600 dark:text-blue-400">
                  {metaConfigData?.tim_penyusun?.length || 9}
                </span>
                <span className="text-sm font-bold text-gray-700 dark:text-gray-300">
                  Personel Tim Penyusun
                </span>
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                SK Kepsek: <strong>{metaConfigData?.nomor_sk || '[BELUM DIISI]'}</strong>
              </p>
            </div>
          </Card>
        </div>

        {/* Live Preview Cards for Pages */}
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Layers size={18} className="text-indigo-600" />
              Struktur Bab &amp; Halaman Naskah KOSP ({compiledPages.length} Halaman / Bab)
            </h3>
            <span className="text-xs text-gray-500 font-medium">
              Klik pada kartu bab untuk langsung menuju &amp; menyunting bab tersebut.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {compiledPages?.map((page, idx) => (
              <div
                key={page.label || `kosp-page-${idx}`}
                onClick={() => handleOpenChapterAction(idx, page.label)}
                className="group p-4 bg-white dark:bg-slate-900 rounded-xl border border-gray-200 dark:border-gray-800 hover:border-indigo-500 dark:hover:border-indigo-500 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between h-40"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                      HALAMAN {idx + 1}
                    </span>
                    <CheckCircle2 size={14} className="text-emerald-500" />
                  </div>
                  <h4 className="font-bold text-sm text-gray-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2">
                    {page.label}
                  </h4>
                </div>

                <div className="text-[11px] text-gray-500 font-medium flex items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold group-hover:underline">
                    Sunting Bab Ini &rarr;
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPrintChapterIndex(idx);
                      setIsPrintModalOpen(true);
                    }}
                    title={`Pratinjau & Cetak ${page.label}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer transition-colors"
                  >
                    <Printer size={11} />
                    <span>Cetak</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Modal Pengaturan SK & Tim Penyusun */}
        {isMetaModalOpen && (
          <Suspense fallback={null}>
            <KospMetaConfigModal
              isOpen={isMetaModalOpen}
              onClose={() => setIsMetaModalOpen(false)}
              initialData={metaConfigData}
              defaultKepsek={namaKepalaSekolah}
              defaultWakasek={wakasekKurikulum}
              treeData={treeData}
              onSave={handleSaveMetaConfig}
              isSaving={isSaving}
            />
          </Suspense>
        )}

        {/* Modal Edit Narasi KOSP Terstruktur (Sinkron DB & Pilar 1 PKKS) */}
        {isEditorOpen && (
          <Suspense fallback={null}>
            <KospNarrativeFormModal
              isOpen={isEditorOpen}
              onClose={() => setIsEditorOpen(false)}
              tahunPelajaranNama={selectedTahunNama}
              initialData={narrativeData}
              initialSection={narrativeSection}
              onSave={handleSaveNarasi}
              isSaving={isSaving}
            />
          </Suspense>
        )}

        {/* Modal Cetak & Ekspor PDF KOSP (Universal Document Printing Engine + Reuse StrukturKurikulumDocumentSheet) */}
        {isPrintModalOpen && (
          <Suspense fallback={<Loader text="Menyiapkan Pratinjau Cetak KOSP..." />}>
            <KospPrintModal
              isOpen={isPrintModalOpen}
              onClose={() => setIsPrintModalOpen(false)}
              documentTitle={`Dokumen KOSP ${sekolahInfo?.nama || ''} TP ${selectedTahunNama}`}
              tahunPelajaranId={selectedTahunId}
              tahunPelajaranNama={selectedTahunNama}
              schoolName={sekolahInfo?.nama || ''}
              kotaSekolah={sekolahInfo?.kota || sekolahInfo?.kecamatan || 'Purwakarta'}
              jenjang={(sekolahInfo as { jenjang?: string } | null)?.jenjang || 'SMK'}
              pages={compiledPages}
              jurusanList={jurusanList}
              mappingAllData={mappingAllData}
              kalenderEvents={kalenderEvents}
              shiftJamPelajaran={shiftJamPelajaran}
              namaKepalaSekolah={namaKepalaSekolah}
              nipKepalaSekolah={nipKepalaSekolah}
              wakasekKurikulum={wakasekKurikulum}
              nipWakasekKurikulum={nipWakasekKurikulum}
              initialChapterIndex={printChapterIndex}
            />
          </Suspense>
        )}
      </div>
    );

    if (hideLayout || isModal) {
      return innerContent;
    }

    return (
      <AcademicPageLayout
        title="Generator KOSP (Kurikulum Operasional Satuan Pendidikan)"
        description="Penyusunan dokumen KOSP otomatis dan live berbasis Word Style per Tahun Pelajaran."
        breadcrumbs={breadcrumbs}
        hardeningModuleKey="kospbuilderpage"
        instruction={{
          title: 'Panduan Modul KOSP Builder',
          description:
            'Modul ini merangkum data live profil sekolah, struktur kurikulum semua jurusan, dan kalender pendidikan menjadi dokumen resmi KOSP.',
          items: [
            { text: 'Pilih Tahun Pelajaran yang ingin disusun dokumen KOSP-nya.' },
            {
              text: 'Atur Legalitas SK & Tim Penyusun melalui tombol "Pengaturan Legalitas SK & Tim".',
            },
            {
              text: 'Jika membuka draf lama, gunakan tombol "Reset ke Template Master Baru" untuk memperbarui struktur halaman resmi KOSP.',
            },
            {
              text: 'Klik pada kartu Bab/Halaman untuk langsung menuju dan menyunting naskah Bab tersebut.',
            },
            {
              text: 'Data Struktur Kurikulum semua jurusan otomatis disuntikkan dari database Absenta sesuai regulasi Kemendikbud.',
            },
            { text: 'Simpan atau langsung cetak dokumen ke format PDF/Word.' },
          ],
        }}
      >
        {innerContent}
      </AcademicPageLayout>
    );
  }
);

KospBuilderView.displayName = 'KospBuilderView';

export default KospBuilderView;
