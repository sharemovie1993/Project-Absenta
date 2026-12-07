import React, { Suspense } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Loader } from '@/components/ui';
import type { UniversalEkologiViewProps } from './EkologiMonitoringView';

const EkologiMonitoringView = React.lazy(() =>
  import('./EkologiMonitoringView').then((m) => ({ default: m.EkologiMonitoringView }))
);

export interface EkologiQuickModalProps extends Omit<UniversalEkologiViewProps, 'isModal'> {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
}

export const EkologiQuickModal: React.FC<EkologiQuickModalProps> = React.memo(({
  isOpen,
  onClose,
  title = 'Ekologi & Adiwiyata (GPBLHS)',
  ...viewProps
}) => {
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      title={title}
      className="w-[98vw] max-w-[98vw] 2xl:max-w-[1720px]"
    >
      <div className="p-3 sm:p-5 max-h-[85vh] overflow-y-auto">
        <Suspense
          fallback={
            <div className="py-16 flex justify-center">
              <Loader size="lg" />
            </div>
          }
        >
          <EkologiMonitoringView
            {...viewProps}
            isModal={true}
            hideLayout={true}
            onClose={onClose}
          />
        </Suspense>
      </div>
    </Modal>
  );
});

EkologiQuickModal.displayName = 'EkologiQuickModal';
