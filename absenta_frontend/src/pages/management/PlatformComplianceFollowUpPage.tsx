/**
 * PlatformComplianceFollowUpPage.tsx
 * Standalone Page Wrapper untuk Pusat Evaluasi Kepatuhan & Kelengkapan Data.
 * Mematuhi Universal Role-Ready View (DRY) Pattern.
 *
 * Seluruh logika bisnis inti, query data, dan antarmuka dipindahkan ke `PlatformComplianceView.tsx`
 * sehingga dapat digunakan kembali secara konsisten baik sebagai:
 * 1. Halaman Penuh Standalone (/management/platform-compliance)
 * 2. Tab Submodul Dashboard Admin (/dashboard?tab=admin&subtab=kepatuhan)
 * 3. Quick-Access Modal Dialog
 */

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  PlatformComplianceView,
  type UniversalPlatformComplianceViewProps,
  type TeacherComplianceItem,
  type StudentComplianceItem,
} from '@/components/management/compliance/PlatformComplianceView';

export type { TeacherComplianceItem, StudentComplianceItem };

export type PlatformComplianceFollowUpPageProps = UniversalPlatformComplianceViewProps;

type ComplianceTabKey = 'GURU' | 'SISWA' | 'TREND' | 'SOSIALISASI';
const VALID_COMPLIANCE_TABS: readonly ComplianceTabKey[] = ['GURU', 'SISWA', 'TREND', 'SOSIALISASI'];

export const PlatformComplianceFollowUpPage: React.FC<PlatformComplianceFollowUpPageProps> = (props) => {
  const [searchParams] = useSearchParams();
  const rawTab = (searchParams.get('tab') || '').toUpperCase() as ComplianceTabKey;
  const queryTab = VALID_COMPLIANCE_TABS.includes(rawTab) ? rawTab : undefined;

  return <PlatformComplianceView hideLayout={false} initialTab={queryTab} {...props} />;
};

export default PlatformComplianceFollowUpPage;
