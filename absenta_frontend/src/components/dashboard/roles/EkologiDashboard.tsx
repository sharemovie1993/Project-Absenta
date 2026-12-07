import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Leaf } from 'lucide-react';
import { InfraErrorBoundary } from '@/components/superadmin/infra/InfraErrorBoundary';
import { UniversalEcosystemTopbar } from './common';
import { EkologiMonitoringView } from '@/components/kesiswaan/ekologi/EkologiMonitoringView';

export interface EkologiDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const EkologiDashboard: React.FC<EkologiDashboardProps> = React.memo(() => {
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-aksi'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-zonas'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-inspeksi'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-bank-sampah'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-tanaman'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-kaders'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] });
    await queryClient.invalidateQueries({ queryKey: ['ekologi-kepanitiaan'] });
    setIsRefreshing(false);
  };

  return (
    <InfraErrorBoundary>
      <div className="w-full space-y-4 sm:space-y-6 pb-12">
        <UniversalEcosystemTopbar
          ecosystem="ekologi"
          title="Dashboard Ekologi & Adiwiyata"
          icon={Leaf}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          actions={
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/20 text-white backdrop-blur-xs border border-white/30">
                🌿 GPBLHS &amp; GAPURA PANCA WALUYA
              </span>
            </div>
          }
        />

        <EkologiMonitoringView roleMode="koordinator" />
      </div>
    </InfraErrorBoundary>
  );
});

EkologiDashboard.displayName = 'EkologiDashboard';
