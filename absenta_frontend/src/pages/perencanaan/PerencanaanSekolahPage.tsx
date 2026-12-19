import React from 'react';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { PerencanaanSekolahView } from '@/components/perencanaan/PerencanaanSekolahView';

const PerencanaanSekolahPage: React.FC = () => {
  return (
    <AcademicPageLayout
      title="Perencanaan Sekolah (RKJM • RKT • RKAS)"
      description="Single Source of Truth (SSOT) perencanaan strategis 4 tahunan, rencana kerja tahunan, dan anggaran sekolah berbasis 8 SNP & Rapor Pendidikan."
      breadcrumbs={[{ label: 'Manajemen Sekolah' }, { label: 'RKJM / RKT / RKAS' }]}
    >
      <PerencanaanSekolahView />
    </AcademicPageLayout>
  );
};

export default PerencanaanSekolahPage;
