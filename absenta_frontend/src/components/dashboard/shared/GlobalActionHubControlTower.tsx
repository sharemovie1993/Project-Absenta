import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Radar,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Info,
  ArrowRight,
  MessageCircle,
  UserCheck,
  ChevronDown,
  ChevronUp,
  Search,
  X,
} from 'lucide-react';
import {
  getGlobalActionHub,
  type GlobalActionRoleKey,
  type GlobalActionUrgency,
} from '@/api/dashboard.api';
import { HubCard } from '@/components/ui/hub';
import { cn } from '@/lib/utils';

interface GlobalActionHubControlTowerProps {
  /** Mode tampilan: operasional (Admin) atau eksekutif (Kepsek) */
  mode?: 'admin' | 'executive';
  className?: string;
}

const URGENCY_STYLES: Record<
  GlobalActionUrgency,
  {
    badge: string;
    dot: string;
    border: string;
    label: string;
    Icon: React.ComponentType<any>;
  }
> = {
  CRITICAL: {
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
    dot: 'bg-rose-500',
    border: 'border-l-rose-500',
    label: 'Kritis',
    Icon: AlertCircle,
  },
  WARNING: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    dot: 'bg-amber-500',
    border: 'border-l-amber-500',
    label: 'Perlu Tindak Lanjut',
    Icon: AlertTriangle,
  },
  INFO: {
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
    dot: 'bg-sky-500',
    border: 'border-l-sky-500',
    label: 'Pantauan',
    Icon: Info,
  },
};

export const GlobalActionHubControlTower: React.FC<GlobalActionHubControlTowerProps> = React.memo(
  ({ mode = 'admin', className }) => {
    const navigate = useNavigate();
    const [selectedRole, setSelectedRole] = useState<'ALL' | GlobalActionRoleKey>('ALL');
    const [selectedUrgency, setSelectedUrgency] = useState<'ALL' | GlobalActionUrgency>('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [showAll, setShowAll] = useState(false);

    const { data: res, isLoading, isFetching, refetch } = useQuery({
      queryKey: ['dashboard-global-action-hub'],
      queryFn: () => getGlobalActionHub(false),
      staleTime: 30 * 1000,
      refetchInterval: (query) => (query.state.data?.data?.summary?.isScanning ? 5000 : false),
    });

    const payload = res?.data;
    const summary = payload?.summary;
    const isScanning = Boolean(summary?.isScanning);
    const divisions = payload?.divisions || [];
    const tasks = payload?.tasks || [];

    const filteredTasks = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return tasks.filter((t) => {
        if (selectedRole !== 'ALL' && t.roleKey !== selectedRole) return false;
        if (selectedUrgency !== 'ALL' && t.urgency !== selectedUrgency) return false;
        if (q) {
          const hay = `${t.title} ${t.subtitle} ${t.roleLabel} ${t.pic?.name || ''} ${t.pic?.unit || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }, [tasks, selectedRole, selectedUrgency, searchQuery]);

    const visibleTasks = showAll ? filteredTasks : filteredTasks.slice(0, 8);

    const handleForceRefresh = async () => {
      await getGlobalActionHub(true).catch(() => null);
      refetch();
    };

    const handleRemindWa = (phone: string, message?: string) => {
      const encoded = encodeURIComponent(
        message || "Assalamu'alaikum, mohon tindak lanjut tugas yang masih menunggu di Absenta. Terima kasih."
      );
      window.open(`https://wa.me/${phone}?text=${encoded}`, '_blank', 'noopener,noreferrer');
    };

    return (
      <HubCard
        className={className}
        title={
          <span className="flex items-center gap-2 flex-wrap">
            <Radar size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              {mode === 'executive'
                ? 'Radar Kepatuhan Tugas Lintas Divisi'
                : 'Control Tower • Radar Tugas Lintas Jabatan'}
            </span>
            {isScanning ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70">
                <RefreshCw size={10} className="animate-spin" />
                <span>Memindai seluruh PTK (SSOT)...</span>
              </span>
            ) : summary?.scannedUsersCount ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70">
                SSOT • {summary.scannedUsersCount} PTK Dipindai
              </span>
            ) : null}
          </span>
        }
        rightAction={
          <div className="flex items-center gap-2">
            {summary && summary.criticalCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                {summary.criticalCount} Kritis
              </span>
            )}
            <button
              type="button"
              onClick={handleForceRefresh}
              disabled={isFetching}
              title="Pindai ulang seluruh PTK & divisi (SSOT Action Hub)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={cn(isFetching && 'animate-spin')} />
              <span>Segarkan</span>
            </button>
          </div>
        }
        bodyClassName="p-3 sm:p-4 space-y-3.5"
      >
        {/* 1. Ringkasan Cepat 4 Pilar */}
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedUrgency('ALL')}
              className={cn(
                'px-3 py-2 rounded-xl border text-left transition-all cursor-pointer',
                selectedUrgency === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
              )}
            >
              <span className="text-[10.5px] font-semibold opacity-75 block">Total Antrean Tugas</span>
              <span className="text-base font-black tabular-nums">
                {summary?.totalTasks ?? 0}
                <span className="text-[11px] font-semibold ml-1 opacity-70">
                  ({summary?.divisionsAffected ?? 0} posisi)
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedUrgency(selectedUrgency === 'CRITICAL' ? 'ALL' : 'CRITICAL')}
              className={cn(
                'px-3 py-2 rounded-xl border text-left transition-all cursor-pointer',
                selectedUrgency === 'CRITICAL'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/50 text-rose-800 dark:text-rose-200 hover:border-rose-300'
              )}
            >
              <span className="text-[10.5px] font-semibold opacity-80 block">Kritis / Mendesak</span>
              <span className="text-base font-black tabular-nums">{summary?.criticalCount ?? 0}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedUrgency(selectedUrgency === 'WARNING' ? 'ALL' : 'WARNING')}
              className={cn(
                'px-3 py-2 rounded-xl border text-left transition-all cursor-pointer',
                selectedUrgency === 'WARNING'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-800/50 text-amber-800 dark:text-amber-200 hover:border-amber-300'
              )}
            >
              <span className="text-[10.5px] font-semibold opacity-80 block">Perlu Tindak Lanjut</span>
              <span className="text-base font-black tabular-nums">{summary?.warningCount ?? 0}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedUrgency(selectedUrgency === 'INFO' ? 'ALL' : 'INFO')}
              className={cn(
                'px-3 py-2 rounded-xl border text-left transition-all cursor-pointer',
                selectedUrgency === 'INFO'
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/70 dark:border-sky-800/50 text-sky-800 dark:text-sky-200 hover:border-sky-300'
              )}
            >
              <span className="text-[10.5px] font-semibold opacity-80 block">Pantauan Umum</span>
              <span className="text-base font-black tabular-nums">{summary?.infoCount ?? 0}</span>
            </button>
          </div>
        )}

        {/* 2. Pencarian Cepat PIC / Tugas + Filter Pill per Jabatan / Divisi */}
        {!isLoading && divisions.length > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowAll(false);
                }}
                placeholder="Cari nama PIC / guru / jurusan / jenis tugas..."
                className="w-full pl-8 pr-8 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setSelectedRole('ALL');
                  setShowAll(false);
                }}
                className={cn(
                  'shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5',
                  selectedRole === 'ALL'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                <span>Semua Posisi</span>
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-md text-[10px] font-black',
                    selectedRole === 'ALL'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  )}
                >
                  {summary?.totalTasks ?? 0}
                </span>
              </button>

              {divisions.map((div) => {
                const active = selectedRole === div.roleKey;
                const hasIssues = div.totalTasks > 0;
                return (
                  <button
                    key={div.roleKey}
                    type="button"
                    onClick={() => {
                      setSelectedRole(div.roleKey);
                      setShowAll(false);
                    }}
                    className={cn(
                      'shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5',
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : hasIssues
                        ? 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        : 'bg-slate-50/70 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500 border-slate-200/60 dark:border-slate-800'
                    )}
                  >
                    <span>{div.roleLabel}</span>
                    <span
                      className={cn(
                        'px-1.5 py-0.2 rounded-md text-[10px] font-black tabular-nums',
                        active
                          ? 'bg-white/20 text-white'
                          : div.criticalCount > 0
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                          : hasIssues
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                          : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                      )}
                    >
                      {hasIssues ? div.totalTasks : '✓'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Daftar Antrean Tugas Lintas Posisi */}
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            ))}
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="py-8 px-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/50 flex flex-col items-center justify-center text-center gap-1.5">
            <CheckCircle2 size={24} className="text-emerald-600 dark:text-emerald-400" />
            <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
              Semua Tugas Terkendali
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
              Tidak ada antrean pekerjaan yang tertunda pada filter posisi ini.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visibleTasks.map((task) => {
              const style = URGENCY_STYLES[task.urgency];
              const UrgencyIcon = style.Icon;
              return (
                <div
                  key={task.id}
                  className={cn(
                    'p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 border-l-4 bg-white dark:bg-slate-900/70 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                    style.border
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border',
                          style.badge
                        )}
                      >
                        <UrgencyIcon size={10} />
                        <span>{style.label}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {task.roleLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {task.countLabel}
                      </span>
                    </div>

                    <h4 className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white leading-snug">
                      {task.title}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {task.subtitle}
                    </p>

                    {task.progress && (
                      <div className="pt-1 max-w-md space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          <span>{task.progress.label}</span>
                          <span className="font-mono font-bold">{task.progress.percent}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              task.progress.variant === 'rose'
                                ? 'bg-rose-500'
                                : task.progress.variant === 'amber'
                                ? 'bg-amber-500'
                                : task.progress.variant === 'emerald'
                                ? 'bg-emerald-500'
                                : 'bg-indigo-500'
                            )}
                            style={{ width: `${Math.min(100, Math.max(0, task.progress.percent))}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {task.pic && (
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 pt-0.5">
                        <UserCheck size={12} className="text-indigo-500 shrink-0" />
                        <span>
                          PIC: {task.pic.name}
                          {task.pic.extraCount ? ` (+${task.pic.extraCount} lainnya)` : ''}
                        </span>
                        {task.pic.unit && (
                          <span className="text-slate-400 dark:text-slate-500">• {task.pic.unit}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {task.pic?.phone && (
                      <button
                        type="button"
                        onClick={() => handleRemindWa(task.pic!.phone!, task.waMessage)}
                        title={`Ingatkan ${task.pic.name} via WhatsApp`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 transition-colors cursor-pointer"
                      >
                        <MessageCircle size={12} />
                        <span>Colek WA</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(task.targetPath)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors cursor-pointer"
                    >
                      <span>{task.actionLabel}</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredTasks.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="w-full py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {showAll ? (
                  <>
                    <ChevronUp size={14} />
                    <span>Ringkas Daftar</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} />
                    <span>Tampilkan Semua ({filteredTasks.length} Tugas)</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </HubCard>
    );
  }
);

GlobalActionHubControlTower.displayName = 'GlobalActionHubControlTower';
