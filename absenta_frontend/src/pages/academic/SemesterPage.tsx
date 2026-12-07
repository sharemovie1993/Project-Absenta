import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Modal, SectionCard } from '../../components/ui';
import SemesterList from '../../components/academic/semester/SemesterList';
import { useAuthStore } from '../../store/authStore';
import { useCapabilities } from '../../hooks/useCapabilities';
import type { Semester } from '../../types/academic';
import { useQuery } from '@tanstack/react-query';
import { getAcademicStats, type AcademicStats } from '../../api/academic-stats.api';
import { getActiveSemester, getSemesterList, semesterQueryKeys } from '../../api/academic/semester.api';
import { Clock, Calendar } from 'lucide-react';
import { AcademicPageLayout } from '../../components/academic/AcademicPageLayout';

const SemesterForm = lazy(() => import('../../components/academic/semester/SemesterForm'));
const SemesterTransitionWizard = lazy(() => import('../../components/academic/semester/SemesterTransitionWizard'));

type ModalMode = 'create' | 'edit' | 'view' | null;

interface ModalState {
  mode: ModalMode;
  semesterId?: string;
  isOpen: boolean;
}

export const SemesterPage: React.FC = () => {
  
  const { isKurikulum, isAdmin, can } = useCapabilities();
  const [modalState, setModalState] = useState<ModalState>({ mode: null, isOpen: false });
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardTargetYearId, setWizardTargetYearId] = useState<string | undefined>(undefined);

  // Permissions
  const canCreate = isAdmin || isKurikulum || can('academic.semesters.create');
  const canEdit = isAdmin || isKurikulum || can('academic.semesters.update');
  const canView = isAdmin || isKurikulum || can('academic.semesters.view.list');
  const canSetActive = isAdmin || isKurikulum || can('academic.semesters.set.active');

  // Queries using React Query
  const { data: statsRes, isLoading: isLoadingStats } = useQuery({
    queryKey: ['academic-stats'],
    queryFn: getAcademicStats,
    enabled: canView,
    staleTime: 5 * 60 * 1000,
  });

  const { data: activeRes } = useQuery({
    queryKey: semesterQueryKeys.active,
    queryFn: getActiveSemester,
    enabled: canView,
    staleTime: 5 * 60 * 1000,
  });

  const stats = statsRes?.data;
  const activeSemesterData = useMemo(() => {
    if (!activeRes?.data) return null;
    return Array.isArray(activeRes.data) ? activeRes.data[0] : activeRes.data;
  }, [activeRes]);

  const navigate = useNavigate();

  const academicStats = useMemo(() => {
    const semName = stats?.semester?.nama_semester || stats?.active_semester || activeSemesterData?.nama_semester;
    const yearName = stats?.tahun_pelajaran?.tahun || (stats?.semester as { TahunPelajaran?: { tahun?: string } } | undefined)?.TahunPelajaran?.tahun || activeSemesterData?.TahunPelajaran?.tahun || '';

    return [
      {
        title: "Total Semester",
        value: stats?.total_semester || 0,
        icon: <Clock size={14} />,
        gradient: "from-indigo-500 to-purple-600"
      },
      {
        title: "Semester Aktif",
        value: semName ? `${semName}${yearName ? ` (${yearName})` : ''}` : '-',
        icon: <Calendar size={14} />,
        gradient: "from-green-500 to-emerald-600",
        onClick: () => navigate('/academic/tahun-pelajaran')
      }
    ];
  }, [stats, activeSemesterData, navigate]);


  const handleCreateSemester = useCallback(() => {
    setModalState({ mode: 'create', isOpen: true });
  }, []);

  const handleEditSemester = useCallback((sem: Semester) => {
    setModalState({ mode: 'edit', semesterId: sem.id, isOpen: true });
  }, []);

  const handleViewSemester = useCallback((sem: Semester) => {
    setModalState({ mode: 'view', semesterId: sem.id, isOpen: true });
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalState({ mode: null, isOpen: false });
  }, []);

  const handleFormSuccess = useCallback(() => {
    handleCloseModal();
    setRefreshTrigger(prev => prev + 1);
  }, [handleCloseModal]);

  const handleWizardDone = useCallback(() => {
    setWizardOpen(false);
    setWizardTargetYearId(undefined);
    setRefreshTrigger(prev => prev + 1);
  }, []);

  const handleCloseWizard = useCallback(() => {
    setWizardOpen(false);
    setWizardTargetYearId(undefined);
  }, []);

  const handleRequestTransition = useCallback((targetYearId?: string) => {
    setWizardTargetYearId(targetYearId);
    setWizardOpen(true);
  }, []);

  return (
    <AcademicPageLayout
      title="Manajemen Semester"
      description="Atur periode belajar Ganjil dan Genap. Digunakan sekali di awal semester baru ketika periode belajar dimulai."
      stats={academicStats}
      isLoadingStats={isLoadingStats}
      breadcrumbs={[
        { label: 'Akademik', path: '/academic' },
        { label: 'Semester', path: '/academic/semester' }
      ]}
      instruction={{
        title: "Panduan Semester",
        description: (
          <div className="space-y-2">
            <p>Semester membagi masa belajar menjadi dua bagian (Ganjil & Genap). Pengaturan ini menentukan ke periode mana kehadiran dan nilai siswa akan disimpan.</p>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-slate-500">
              <p><strong>Fungsi:</strong> Mengaktifkan masa belajar Ganjil atau Genap.</p>
              <p><strong>Waktu Penggunaan:</strong> Sekali di awal semester baru ketika periode belajar dimulai.</p>
            </div>
          </div>
        ),
        items: [
          { text: "Satu Tahun Pelajaran biasanya terdiri dari 2 Semester (Ganjil & Genap)." },
          { text: "Mengaktifkan Semester akan otomatis mengaktifkan Tahun Pelajaran induknya & menonaktifkan yang lain." },
          { text: "Sistem otomatis mengaktifkan status siswa (NAIK/TINGGAL -> AKTIF) saat semester diaktifkan." }
        ]
      }}
      canView={canView}
      permissionMessage="Anda tidak memiliki izin untuk mengakses halaman data semester."
      hardeningModuleKey="semesterpage"
    >
      <div className="space-y-6">
        <SectionCard
          fullWidth
          noPadding
        >
          <SemesterList
            onAdd={canCreate ? handleCreateSemester : undefined}
            onEdit={canEdit ? handleEditSemester : undefined}
            onView={handleViewSemester}
            onRefresh={() => setRefreshTrigger(prev => prev + 1)}
            refreshTrigger={refreshTrigger}
            activeSemester={activeSemesterData}
            onRequestTransition={canSetActive ? handleRequestTransition : undefined}
            toolbarRight={canSetActive ? (
              <Card className="p-2 border-gray-100 dark:border-slate-800 dark:bg-slate-900/50 shadow-none">
                <div className="flex items-center gap-3">
                  <div className="hidden sm:flex items-center gap-2">
                    <div className="p-1.5 bg-blue-50 dark:bg-blue-900/20 rounded-md">
                      <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div className="hidden md:block">
                      <p className="text-[11px] font-bold text-gray-800 dark:text-gray-200 leading-tight">Transisi Semester</p>
                      <p className="text-[9px] text-gray-500 dark:text-gray-400 leading-tight">Pindah semester dengan aman</p>
                    </div>
                  </div>
                  <Button variant="toolbarPrimary" size="toolbar" onClick={() => handleRequestTransition()} className="h-8 text-xs">Buka Wizard</Button>
                </div>
              </Card>
            ) : undefined}
          />
        </SectionCard>
      </div>

      <Modal
        isOpen={modalState.isOpen}
        onClose={handleCloseModal}
        title={modalState.mode === 'create' ? 'Tambah Semester' : 'Data Semester'}
        size="lg"
      >
        {modalState.mode && (
          <Suspense fallback={<div className="p-8 text-center text-gray-500">Memuat form...</div>}>
            <SemesterForm
              semesterId={modalState.semesterId}
              mode={modalState.mode}
              onSuccess={handleFormSuccess}
              onCancel={handleCloseModal}
            />
          </Suspense>
        )}
      </Modal>

      <Modal
        isOpen={wizardOpen}
        onClose={handleCloseWizard}
        title="Wizard Transisi Semester"
        size="3xl"
      >
        {wizardOpen && (
          <Suspense fallback={<div className="p-8 text-center text-gray-500">Memuat form...</div>}>
            <SemesterTransitionWizard
              initialTargetYearId={wizardTargetYearId}
              onDone={handleWizardDone}
              onClose={handleCloseWizard}
            />
          </Suspense>
        )}
      </Modal>
    </AcademicPageLayout>
  );
};

export default SemesterPage;

