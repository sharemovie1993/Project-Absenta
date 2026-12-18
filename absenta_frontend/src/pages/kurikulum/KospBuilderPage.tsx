import React from 'react';
import { KospBuilderView } from '@/components/kurikulum/kosp/KospBuilderView';

/**
 * Standalone Page Wrapper untuk Generator KOSP.
 * Mengadopsi standar Universal Role-Ready View (DRY Pattern).
 */
export const KospBuilderPage: React.FC = () => {
  return <KospBuilderView hideLayout={false} />;
};

export default KospBuilderPage;
