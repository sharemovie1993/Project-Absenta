import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './Button';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary';
  zIndex?: number;
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Konfirmasi',
  cancelText = 'Batal',
  variant = 'primary',
  zIndex = 200
}: ConfirmModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="sm" title={title} zIndex={zIndex}>
      <div className="p-6 pt-2">
        <p className="text-gray-600 dark:text-gray-300 mb-6">
          {message}
        </p>
        <div className="flex justify-end space-x-3">
          <Button type="button" variant="outline" onClick={onClose}>
            {cancelText}
          </Button>
          <Button 
            type="button"
            variant={variant} 
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | '6xl' | '7xl' | 'full';
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | '6xl' | '7xl' | 'full';
  className?: string;
  contentClassName?: string;
  placement?: 'center' | 'bottom' | 'top';
  zIndex?: number;
  disableClose?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
  full: 'max-w-[96vw]',
};

export function Modal({ 
  isOpen, 
  onClose, 
  title, 
  description,
  children, 
  size,
  maxWidth,
  className,
  contentClassName,
  placement = 'center',
  zIndex = 50,
  disableClose = false,
  closeOnBackdropClick = true,
  closeOnEscape = true
}: ModalProps) {
  const rawKey = maxWidth || size || 'md';
  const cleanKey = (typeof rawKey === 'string' ? rawKey.replace(/^max-w-/, '') : rawKey) as keyof typeof sizeClasses;
  const activeSizeClass = sizeClasses[cleanKey] || sizeClasses[rawKey as keyof typeof sizeClasses] || sizeClasses.md;
  const isMouseDownOnWrapper = React.useRef(false);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    isMouseDownOnWrapper.current = e.target === e.currentTarget || (e.target as HTMLElement).getAttribute('data-backdrop') === 'true';
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const isBackdropClick = e.target === e.currentTarget || (e.target as HTMLElement).getAttribute('data-backdrop') === 'true';
    if (isMouseDownOnWrapper.current && isBackdropClick) {
      if (!disableClose && closeOnBackdropClick) {
        onClose();
      }
    }
    isMouseDownOnWrapper.current = false;
  };

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  // Close modal on Escape key & manage body scroll lock
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if ((e.key === 'Escape' || e.code === 'Escape') && isOpen && !disableClose && closeOnEscape) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape, true);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleEscape, true);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, disableClose, closeOnEscape]);

  const modalElement = (
    <AnimatePresence>
      {isOpen && (
        <div 
          className={cn(
            "fixed inset-0 flex p-2 sm:p-4 print:p-0 print:m-0 print:static print:block print:w-full print:h-auto print:max-h-none",
            placement === 'bottom' ? 'items-end justify-center' : placement === 'top' ? 'items-start justify-center' : 'items-center justify-center'
          )} 
          style={{
            zIndex,
            paddingTop: 'max(var(--mobile-top-gap, 0px), env(safe-area-inset-top, 0px), 12px)',
            paddingBottom: 'max(var(--mobile-bottom-gap, 0px), env(safe-area-inset-bottom, 0px), 12px)',
            paddingLeft: 'max(env(safe-area-inset-left, 0px), 8px)',
            paddingRight: 'max(env(safe-area-inset-right, 0px), 8px)',
          }}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
        >
          {/* Backdrop */}
          <motion.div
            data-backdrop="true"
            className="absolute inset-0 bg-black/50 backdrop-blur-sm z-0 print:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          
          {/* Modal Content */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? "modal-title" : undefined}
            aria-describedby={description ? "modal-description" : undefined}
            className={cn(
              'relative z-10 bg-white dark:bg-slate-900 rounded-xl sm:rounded-2xl shadow-xl border border-gray-200 dark:border-slate-700 w-full overflow-hidden max-h-full sm:max-h-[92vh] flex flex-col print:border-none print:shadow-none print:max-h-none print:h-auto print:overflow-visible print:w-full print:bg-transparent print:static print:rounded-none print:block print:p-0 print:m-0',
              activeSizeClass,
              className
            )}
            initial={{ scale: 0.95, opacity: 0, y: placement === 'bottom' ? 20 : placement === 'top' ? -20 : 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: placement === 'bottom' ? 20 : placement === 'top' ? -20 : 20 }}
            transition={{ type: 'spring', duration: 0.3 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            {title ? (
              <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-gray-200 dark:border-slate-700 shrink-0 print:hidden">
                <h2 id="modal-title" className="text-lg font-semibold text-gray-900 dark:text-white">
                  {title}
                </h2>
                {!disableClose && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={onClose}
                    className="h-8 w-8 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 p-0"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </Button>
                )}
              </div>
            ) : (
              !disableClose && (
                <div className="absolute top-4 right-4 z-50 print:hidden">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={onClose}
                    className="h-8 w-8 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 p-0 shadow-sm bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </Button>
                </div>
              )
            )}
            
            {/* Description */}
            {description && (
              <div className={cn('px-6 print:hidden', title ? 'pt-2 pb-4' : 'pt-6 pb-4')}>
                <p id="modal-description" className="text-sm text-gray-600 dark:text-gray-400">
                  {description}
                </p>
              </div>
            )}
            
            {/* Content */}
            <div className={cn('p-3 sm:p-6 overflow-y-auto flex-1 print:overflow-visible print:p-0 print:m-0 print:max-h-none print:h-auto print:block print:w-full', (title || description) && 'pt-2.5 sm:pt-4', 'max-h-[calc(96vh-80px)] sm:max-h-[calc(92vh-100px)]', contentClassName)}>
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalElement, document.body) : modalElement;
}

// Modal Footer component for consistent button layout
export function ModalFooter({ 
  children, 
  className 
}: { 
  children: React.ReactNode; 
  className?: string; 
}) {
  return (
    <div className={cn(
      'flex items-center justify-end gap-3 pt-4 border-t border-gray-200 dark:border-slate-700 mt-6',
      className
    )}>
      {children}
    </div>
  );
}

// Export both components
export default Modal;
