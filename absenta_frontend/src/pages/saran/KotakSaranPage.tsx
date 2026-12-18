import React from 'react';
import { KotakSaranView } from '@/components/saran/KotakSaranView';

export const KotakSaranPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-4 sm:py-6">
      <KotakSaranView />
    </div>
  );
};

export default KotakSaranPage;
