import React from 'react';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { SectionCard } from '@/components/ui';
import { ExpoGuestbookView } from '@/components/academic/expo/ExpoGuestbookView';

export const ExpoGuestbookPage: React.FC = () => {
  return (
    <AcademicPageLayout
      title="Expo Sekolah & Buku Tamu Stand Jurusan"
      description="Cetak QR Code per stand jurusan untuk menjaring tamu, otomatis disambut WA Gateway, dan kumpulkan feedback interaktif via Chatbot."
      hardeningModuleKey="expo_guestbook"
      instruction="Cetak poster QR Code per stand jurusan untuk dipajang di meja Expo, unggah brosur jurusan agar chatbot WA dapat mengirimkannya otomatis, dan pantau daftar tamu serta foto selfie secara real-time."
      breadcrumbs={[
        { label: 'Akademik', path: '/academic/tahun-pelajaran' },
        { label: 'Expo Stand Jurusan' },
      ]}
    >
      <SectionCard fullWidth className="flex flex-col w-full min-w-0">
        <ExpoGuestbookView hideLayout />
      </SectionCard>
    </AcademicPageLayout>
  );
};

export default ExpoGuestbookPage;
