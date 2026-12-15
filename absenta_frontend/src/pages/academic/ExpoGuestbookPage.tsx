import React from 'react';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { ExpoGuestbookView } from '@/components/academic/expo/ExpoGuestbookView';

export const ExpoGuestbookPage: React.FC = () => {
  return (
    <AcademicPageLayout
      title="Expo Sekolah & Buku Tamu Stand Jurusan"
      description="Cetak QR Code per stand jurusan untuk menjaring tamu, otomatis disambut WA Gateway, dan kumpulkan feedback interaktif via Chatbot."
      breadcrumbs={[
        { label: 'Akademik', path: '/academic/tahun-pelajaran' },
        { label: 'Expo Stand Jurusan' },
      ]}
    >
      <ExpoGuestbookView />
    </AcademicPageLayout>
  );
};

export default ExpoGuestbookPage;
