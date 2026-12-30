import React, { useEffect, useState, useCallback } from 'react';
import {
  History,
  X,
  Clock,
  User as UserIcon,
  Layers,
  Database,
  Copy,
  Check,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Badge, Button } from '../../../components/ui';
import type { ActivityLogItem } from '../../../api/activityLog.api';
import { cn } from '../../../lib/utils';
import { getActionBadgeStyle } from './activityLog.helpers';

interface ActivityLogDetailModalProps {
  log: ActivityLogItem | null;
  onClose: () => void;
}

export const ActivityLogDetailModal: React.FC<ActivityLogDetailModalProps> = ({
  log,
  onClose,
}) => {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!log) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [log, onClose]);

  const handleCopyLogId = useCallback((id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(true);
    toast.success('ID log disalin');
    setTimeout(() => setCopiedId(false), 1800);
  }, []);

  if (!log) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-log-detail-title"
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="activity-log-detail-title"
                className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate"
              >
                Detail Jejak Aktivitas
              </h3>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[11px] font-mono text-slate-400 truncate">
                  ID: {log.id}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyLogId(log.id)}
                  className="p-1 text-slate-400 hover:text-indigo-600 transition-colors"
                  title="Salin ID Log"
                  aria-label="Salin ID Log"
                >
                  {copiedId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal detail"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Badge
                className={cn(
                  'inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-md tracking-wide border',
                  getActionBadgeStyle(log.action)
                )}
              >
                <span>{log.action}</span>
              </Badge>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5" />
                {new Date(log.created_at).toLocaleString('id-ID', {
                  dateStyle: 'full',
                  timeStyle: 'medium',
                })}
              </span>
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-100 font-semibold leading-relaxed">
              {log.description}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                <UserIcon className="w-3.5 h-3.5" />
                Pelaku / Pengguna
              </div>
              <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                {log.user?.name || 'Sistem Otomatis'}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                {log.user?.email || '-'}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                <Layers className="w-3.5 h-3.5" />
                Entitas Target
              </div>
              <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                {log.entity || '-'}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                ID Entitas: {log.entity_id || '-'}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              <Database className="w-3.5 h-3.5" />
              Metadata Teknis (Tersanitasi)
            </div>
            {log.metadata && Object.keys(log.metadata).length > 0 ? (
              <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-60">
                {JSON.stringify(log.metadata, null, 2)}
              </pre>
            ) : (
              <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 text-center text-xs">
                Tidak ada metadata tambahan yang tercatat pada aktivitas ini.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="text-xs font-bold px-4 min-h-[40px] rounded-xl"
          >
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ActivityLogDetailModal;
