import React from 'react';
import { WaliKelasView } from '@/components/kurikulum/wali-kelas/WaliKelasView';

export interface KurikulumWaliKelasTabProps {
  tahunPelajaranId?: string;
  onTahunPelajaranChange?: (tpId: string) => void;
}

export const KurikulumWaliKelasTab: React.FC<KurikulumWaliKelasTabProps> = ({
  tahunPelajaranId,
  onTahunPelajaranChange,
}) => {
  return (
    <div className="w-full min-w-0">
      <WaliKelasView
        hideLayout={true}
        tahunPelajaranId={tahunPelajaranId}
        onTahunPelajaranChange={onTahunPelajaranChange}
      />
    </div>
  );
};

export default KurikulumWaliKelasTab;
