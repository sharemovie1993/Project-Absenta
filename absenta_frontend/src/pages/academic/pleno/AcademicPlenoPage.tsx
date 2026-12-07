import React from 'react';
import { AcademicPlenoView } from '@/components/academic/pleno/AcademicPlenoView';

/**
 * Standalone Page Wrapper untuk rute /academic/pleno
 * Memanggil Core Universal Role-Ready View (DRY) secara penuh.
 */
export const AcademicPlenoPage: React.FC = () => {
  return <AcademicPlenoView />;
};

export default AcademicPlenoPage;
