import React from 'react';
import { StudentCardView, type UniversalStudentCardViewProps } from '@/components/academic/student-card/StudentCardView';

/**
 * Standalone Page Wrapper untuk Editor & Cetak Kartu Pelajar/Pegawai.
 * Menggunakan pola Universal Role-Ready View (DRY) dari StudentCardView.
 */
const StudentCardPage: React.FC<UniversalStudentCardViewProps> = (props) => {
  return <StudentCardView {...props} />;
};

export default StudentCardPage;
