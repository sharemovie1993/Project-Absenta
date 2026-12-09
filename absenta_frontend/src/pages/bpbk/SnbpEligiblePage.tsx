import React, { lazy, Suspense } from 'react';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { SectionCard } from '@/components/ui';
import { Loader } from '@/components/ui/Loader';

const SnbpEligibleView = lazy(() =>
  import('@/components/bpbk/snbp/SnbpEligibleView').then((m) => ({ default: m.SnbpEligibleView }))
);

export default React.memo(function SnbpEligiblePage({ hideLayout = false }: { hideLayout?: boolean }) {
  return (
    <PremiumFeatureGate
      moduleName="BPBK"
      featureName="SNBP Eligible & Peminatan Lanjutan"
      description="Penentuan siswa eligible SNBP/jalur prestasi multi-jenjang, integrasi nilai PKL SMK, dan asesmen peminatan."
    >
      <AcademicPageLayout
        hideHeaderAndBreadcrumbs={hideLayout}
        title="SNBP Eligible & Peminatan Lanjutan"
        breadcrumbs={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Bimbingan Konseling', path: '/bpbk/dashboard' },
          { label: 'SNBP & Peminatan', path: '/bpbk/snbp-eligible' },
        ]}
        hardeningModuleKey="bpbk_snbp"
      >
        <SectionCard fullWidth className="flex flex-col w-full min-w-0">
          <Suspense fallback={<Loader />}>
            <SnbpEligibleView hideLayout={hideLayout} />
          </Suspense>
        </SectionCard>
      </AcademicPageLayout>
    </PremiumFeatureGate>
  );
});
