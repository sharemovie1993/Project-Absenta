import React, { useMemo, useState, useRef, useEffect, useCallback, useDeferredValue } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Radar,
  RefreshCw,
  CheckCircle2,
  ArrowRight,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  getGlobalActionHub,
  type GlobalActionRoleKey,
  type GlobalActionTaskItem,
  type GlobalActionUrgency,
} from '@/api/dashboard.api';
import { HubCard } from '@/components/ui/hub';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { cn } from '@/lib/utils';

interface GlobalActionHubControlTowerProps {
  /** Mode tampilan: operasional (Admin) atau eksekutif (Kepsek) */
  mode?: 'admin' | 'executive';
  className?: string;
}

interface PicTaskGroup {
  picKey: string;
  picName: string;
  picFoto?: string | null;
  picPhone?: string | null;
  extraCount?: number;
  roles: string[];
  tasks: GlobalActionTaskItem[];
  pendingTasks: GlobalActionTaskItem[];
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  completedCount: number;
  avgPercent: number | null;
}

const URGENCY_RANK: Record<GlobalActionUrgency, number> = {
  CRITICAL: 0,
  WARNING: 1,
  INFO: 2,
};

function isTaskCompleted(task: GlobalActionTaskItem): boolean {
  if (task.progress && task.progress.total > 0 && task.progress.percent >= 100) {
    return true;
  }
  const lbl = String(task.countLabel || '').trim().toLowerCase();
  if (lbl === 'lengkap' || lbl === 'selesai' || lbl === 'tuntas' || lbl === '100%') {
    return true;
  }
  return false;
}

function cleanActionLabel(raw: string): string {
  return String(raw || 'Buka').replace(/\s*[➔→]+\s*$/g, '').trim() || 'Buka';
}

function cleanSubtitle(raw: string): string {
  return String(raw || '')
    .replace(/^Anda seorang [^.]+\.\s*/i, '')
    .trim();
}

const URGENCY_DOT: Record<GlobalActionUrgency, string> = {
  CRITICAL: 'bg-rose-500',
  WARNING: 'bg-amber-500',
  INFO: 'bg-sky-500',
};

const URGENCY_BADGE: Record<GlobalActionUrgency, string> = {
  CRITICAL: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
  WARNING: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  INFO: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
};

export const GlobalActionHubControlTower: React.FC<GlobalActionHubControlTowerProps> = React.memo(
  ({ mode = 'admin', className }) => {
    const navigate = useNavigate();
    const [selectedRole, setSelectedRole] = useState<'ALL' | GlobalActionRoleKey>('ALL');
    const [selectedUrgency, setSelectedUrgency] = useState<'ALL' | GlobalActionUrgency>('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const [showCompleted, setShowCompleted] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [expandedPicKeys, setExpandedPicKeys] = useState<Record<string, boolean>>({});

    // Scroll controls untuk bar filter posisi (identik dengan navigasi tab Hero Dashboard)
    const pillScrollRef = useRef<HTMLDivElement | null>(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const updateScrollButtons = useCallback(() => {
      const el = pillScrollRef.current;
      if (!el) return;
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    const scrollPills = (dir: 'left' | 'right') => {
      const el = pillScrollRef.current;
      if (!el) return;
      el.scrollBy({ left: dir === 'left' ? -260 : 260, behavior: 'smooth' });
    };

    const toggleExpandPic = useCallback((picKey: string) => {
      setExpandedPicKeys((prev) => ({ ...prev, [picKey]: !prev[picKey] }));
    }, []);

    const { data: res, isLoading, isFetching, refetch } = useQuery({
      queryKey: ['dashboard-global-action-hub', showCompleted],
      queryFn: () => getGlobalActionHub(false, showCompleted),
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
      refetchInterval: (query) => (query.state.data?.data?.summary?.isScanning ? 5000 : false),
    });

    const payload = res?.data;
    const summary = payload?.summary;
    const isScanning = Boolean(summary?.isScanning);
    const rawDivisions = payload?.divisions || [];
    const rawTasks = payload?.tasks || [];

    // Backend sudah memfilter includeCompleted=0 secara default (hemat payload JSON ~40%)
    const { pendingTasks, completedCount } = useMemo(() => {
      let localDone = 0;
      const pending: GlobalActionTaskItem[] = [];
      for (const t of rawTasks) {
        if (isTaskCompleted(t)) {
          localDone += 1;
        } else {
          pending.push(t);
        }
      }
      return {
        pendingTasks: pending,
        completedCount: summary?.completedCount ?? localDone,
      };
    }, [rawTasks, summary?.completedCount]);

    const activePool = showCompleted ? rawTasks : pendingTasks;

    // Hitung ulang KPI & badge divisi sesuai mode (hanya belum tuntas vs termasuk tuntas)
    const computedSummary = useMemo(() => {
      const criticalCount = activePool.filter((t) => t.urgency === 'CRITICAL').length;
      const warningCount = activePool.filter((t) => t.urgency === 'WARNING').length;
      const infoCount = activePool.filter((t) => t.urgency === 'INFO').length;
      const activeRoleSet = new Set(activePool.map((t) => t.roleKey));
      return {
        totalTasks: activePool.length,
        criticalCount,
        warningCount,
        infoCount,
        divisionsAffected: activeRoleSet.size,
      };
    }, [activePool]);

    const computedDivisions = useMemo(() => {
      return rawDivisions.map((div) => {
        const items = activePool.filter((t) => t.roleKey === div.roleKey);
        return {
          ...div,
          totalTasks: items.length,
          criticalCount: items.filter((i) => i.urgency === 'CRITICAL').length,
          warningCount: items.filter((i) => i.urgency === 'WARNING').length,
        };
      });
    }, [rawDivisions, activePool]);

    useEffect(() => {
      updateScrollButtons();
      const el = pillScrollRef.current;
      if (!el) return;
      el.addEventListener('scroll', updateScrollButtons, { passive: true });
      window.addEventListener('resize', updateScrollButtons);
      return () => {
        el.removeEventListener('scroll', updateScrollButtons);
        window.removeEventListener('resize', updateScrollButtons);
      };
    }, [computedDivisions.length, updateScrollButtons]);

    const filteredTasks = useMemo(() => {
      const q = deferredSearchQuery.trim().toLowerCase();
      return activePool.filter((t) => {
        if (selectedRole !== 'ALL' && t.roleKey !== selectedRole) return false;
        if (selectedUrgency !== 'ALL' && t.urgency !== selectedUrgency) return false;
        if (q) {
          const hay = `${t.title} ${t.subtitle} ${t.roleLabel} ${t.pic?.name || ''} ${t.pic?.unit || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }, [activePool, selectedRole, selectedUrgency, deferredSearchQuery]);

    // Opsi A: Kelompokkan per PIC (1 Orang = 1 Baris Ringkas, Anti-Noise)
    const groupedByPic = useMemo<PicTaskGroup[]>(() => {
      const map = new Map<string, PicTaskGroup>();

      for (const task of filteredTasks) {
        const picName = (task.pic?.name || task.roleLabel || 'Tim Sekolah').trim();
        const picKey = task.pic?.guruId
          ? `guru:${task.pic.guruId}`
          : `name:${picName.toLowerCase()}`;

        let group = map.get(picKey);
        if (!group) {
          group = {
            picKey,
            picName,
            picFoto: task.pic?.foto || null,
            picPhone: task.pic?.phone || null,
            extraCount: task.pic?.extraCount,
            roles: [],
            tasks: [],
            pendingTasks: [],
            criticalCount: 0,
            warningCount: 0,
            infoCount: 0,
            completedCount: 0,
            avgPercent: null,
          };
          map.set(picKey, group);
        }

        if (!group.picFoto && task.pic?.foto) group.picFoto = task.pic.foto;
        if (!group.picPhone && task.pic?.phone) group.picPhone = task.pic.phone;
        if (task.roleLabel && !group.roles.includes(task.roleLabel)) {
          group.roles.push(task.roleLabel);
        }

        group.tasks.push(task);
        if (isTaskCompleted(task)) {
          group.completedCount += 1;
        } else {
          group.pendingTasks.push(task);
          if (task.urgency === 'CRITICAL') group.criticalCount += 1;
          else if (task.urgency === 'WARNING') group.warningCount += 1;
          else group.infoCount += 1;
        }
      }

      const list = Array.from(map.values());
      for (const g of list) {
        g.tasks.sort((a, b) => {
          const aDone = isTaskCompleted(a) ? 1 : 0;
          const bDone = isTaskCompleted(b) ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          return URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
        });
        const withProg = g.pendingTasks.filter((t) => t.progress && t.progress.total > 0);
        if (withProg.length > 0) {
          const sum = withProg.reduce((acc, t) => acc + (t.progress?.percent || 0), 0);
          g.avgPercent = Math.round(sum / withProg.length);
        }
      }

      list.sort((a, b) => {
        if (b.criticalCount !== a.criticalCount) return b.criticalCount - a.criticalCount;
        if (b.warningCount !== a.warningCount) return b.warningCount - a.warningCount;
        if (b.pendingTasks.length !== a.pendingTasks.length) {
          return b.pendingTasks.length - a.pendingTasks.length;
        }
        return a.picName.localeCompare(b.picName, 'id');
      });

      return list;
    }, [filteredTasks]);

    const visibleGroups = showAll ? groupedByPic : groupedByPic.slice(0, 12);

    const handleForceRefresh = async () => {
      await getGlobalActionHub(true, showCompleted).catch(() => null);
      refetch();
    };

    const handleRemindPicWa = (group: PicTaskGroup, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const phone = group.picPhone;
      if (!phone || group.pendingTasks.length === 0) return;

      const senderLabel =
        mode === 'executive' ? 'arahan & pengingat dari Kepala Sekolah' : 'pengingat ramah dari Admin Sekolah';

      if (group.pendingTasks.length === 1) {
        const task = group.pendingTasks[0];
        const cleanSub = cleanSubtitle(task.subtitle);
        const msg =
          task.waMessage ||
          `Assalamu'alaikum ${group.picName}, ${senderLabel} terkait tugas di Absenta (${task.roleLabel}): "${task.title}"${cleanSub ? ` — ${cleanSub}` : ''}. Mohon tindak lanjutnya ya. Terima kasih.`;
        window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
        return;
      }

      const bullets = group.pendingTasks
        .slice(0, 6)
        .map((t, idx) => `${idx + 1}. [${t.roleLabel}] ${t.title} (${t.countLabel})`)
        .join('\n');
      const moreNote =
        group.pendingTasks.length > 6 ? `\n...dan ${group.pendingTasks.length - 6} tugas lainnya.` : '';
      const combinedMsg = `Assalamu'alaikum ${group.picName}, ${senderLabel} terkait ${group.pendingTasks.length} tugas tertunda di Absenta:\n${bullets}${moreNote}\n\nMohon tindak lanjutnya melalui portal Absenta. Terima kasih.`;
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(combinedMsg)}`, '_blank', 'noopener,noreferrer');
    };

    return (
      <HubCard
        className={className}
        title={
          <span className="flex items-center gap-2 flex-wrap">
            <Radar size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              {mode === 'executive'
                ? 'Radar Kepatuhan Tugas Lintas Divisi'
                : 'Control Tower • Radar Tugas per PIC'}
            </span>
            {isScanning ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70">
                <RefreshCw size={10} className="animate-spin" />
                <span>Memindai PTK...</span>
              </span>
            ) : groupedByPic.length > 0 ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70 tabular-nums">
                {groupedByPic.length} PIC • {filteredTasks.length} Tugas
              </span>
            ) : summary?.scannedUsersCount ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70">
                SSOT • {summary.scannedUsersCount} PTK
              </span>
            ) : null}
          </span>
        }
        rightAction={
          <button
            type="button"
            onClick={handleForceRefresh}
            disabled={isFetching}
            title="Pindai ulang seluruh PTK & divisi (SSOT Action Hub)"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={11} className={cn(isFetching && 'animate-spin')} />
            <span>Segarkan</span>
          </button>
        }
        bodyClassName="p-3 sm:p-4 space-y-2.5"
      >
        {/* 1. Toolbar Terpadu High-Density (Filter Status + Posisi + Pencarian dalam 1-2 Baris Ramping) */}
        {isLoading ? (
          <div className="h-9 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            {/* Segmented Filter Urgensi (Kompak, menggantikan 4 pil raksasa) */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 overflow-x-auto no-scrollbar shrink-0">
              {[
                { id: 'ALL', label: showCompleted ? 'Semua' : 'Belum Tuntas', count: computedSummary.totalTasks, activeCls: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' },
                { id: 'CRITICAL', label: 'Kritis', count: computedSummary.criticalCount, activeCls: 'bg-rose-600 text-white' },
                { id: 'WARNING', label: 'Tindak Lanjut', count: computedSummary.warningCount, activeCls: 'bg-amber-500 text-white' },
                { id: 'INFO', label: 'Pantauan', count: computedSummary.infoCount, activeCls: 'bg-sky-600 text-white' },
              ].map((pill) => {
                const isActive = selectedUrgency === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setSelectedUrgency(isActive && pill.id !== 'ALL' ? 'ALL' : (pill.id as any))}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0',
                      isActive
                        ? `${pill.activeCls} shadow-2xs`
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={cn(
                        'px-1.5 py-0.2 rounded-md text-[10px] font-black tabular-nums',
                        isActive ? 'bg-white/20 text-current' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                      )}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Filter Posisi (Select Ramping) + Pencarian + Toggle Tuntas */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:justify-end min-w-0">
              {computedDivisions.length > 0 && (
                <select
                  value={selectedRole}
                  onChange={(e) => {
                    setSelectedRole(e.target.value);
                    setShowAll(false);
                  }}
                  aria-label="Filter berdasarkan posisi atau divisi"
                  className="h-8 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer shrink-0 sm:max-w-[200px]"
                >
                  <option value="ALL">Semua Posisi ({computedSummary.totalTasks})</option>
                  {computedDivisions.map((div) => (
                    <option key={div.roleKey} value={div.roleKey}>
                      {div.roleLabel} {div.totalTasks > 0 ? `(${div.totalTasks})` : '(✓ Tuntas)'}
                    </option>
                  ))}
                </select>
              )}

              <div className="relative flex-1 sm:max-w-[260px] min-w-0">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowAll(false);
                  }}
                  placeholder="Cari PIC, guru, atau tugas..."
                  className="w-full h-8 pl-8 pr-7 rounded-xl text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCompleted((prev) => !prev);
                    setShowAll(false);
                  }}
                  className={cn(
                    'shrink-0 h-8 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer',
                    showCompleted
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  )}
                >
                  {showCompleted ? <EyeOff size={12} /> : <Eye size={12} />}
                  <span>{showCompleted ? 'Sembunyikan' : `Tuntas (${completedCount})`}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 3. Daftar Grup per PIC (1 Orang = 1 Baris Ringkas, Klik untuk Expand Rincian) */}
        {isLoading ? (
          <div className="space-y-1.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            ))}
          </div>
        ) : visibleGroups.length === 0 ? (
          <div className="py-6 px-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/50 flex flex-col items-center justify-center text-center gap-1">
            <CheckCircle2 size={20} className="text-emerald-600 dark:text-emerald-400" />
            <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
              Semua Tugas Terkendali
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
              Tidak ada antrean pekerjaan tertunda pada filter ini.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden bg-white dark:bg-slate-900/60">
            {visibleGroups.map((group) => {
              const isExpanded = Boolean(expandedPicKeys[group.picKey]);
              const allDone = group.pendingTasks.length === 0;
              const primaryTask = group.tasks[0];
              const extraTasksCount = group.tasks.length - 1;
              const dotClass = allDone
                ? 'bg-emerald-500'
                : group.criticalCount > 0
                ? 'bg-rose-500'
                : group.warningCount > 0
                ? 'bg-amber-500'
                : 'bg-sky-500';

              return (
                <div key={group.picKey} className={cn(allDone && 'opacity-70')}>
                  {/* Baris Utama PIC — Ringkas & Bersih */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleExpandPic(group.picKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleExpandPic(group.picKey);
                      }
                    }}
                    className="px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer select-none"
                  >
                    {/* Kiri: Avatar Bulat Kecil + Nama PIC + Ringkasan 1 Baris */}
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <PersonPhoto
                          name={group.picName}
                          foto={group.picFoto}
                          variant="avatar"
                          size="sm"
                          className="!w-9 !h-9"
                        />
                        <span
                          className={cn(
                            'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900',
                            dotClass
                          )}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate max-w-[260px] sm:max-w-[340px]">
                            {group.picName}
                            {group.extraCount ? (
                              <span className="text-[11px] font-semibold text-slate-400 ml-1">
                                (+{group.extraCount})
                              </span>
                            ) : null}
                          </span>
                          {selectedRole === 'ALL' && group.roles.slice(0, 2).map((role) => (
                            <span
                              key={role}
                              className="hidden sm:inline-block px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0"
                            >
                              {role}
                            </span>
                          ))}
                          {selectedRole === 'ALL' && group.roles.length > 2 && (
                            <span className="hidden sm:inline-block text-[10px] font-medium text-slate-400">
                              +{group.roles.length - 2}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {primaryTask?.title}
                          {extraTasksCount > 0 ? (
                            <span className="text-indigo-600 dark:text-indigo-400 font-semibold ml-1.5">
                              +{extraTasksCount} tugas lainnya
                            </span>
                          ) : primaryTask?.countLabel ? (
                            <span className="text-slate-400 dark:text-slate-500 ml-1.5">
                              • {primaryTask.countLabel}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    {/* Kanan: Badge Ringkas Urgensi + Tombol WA Halus + Expand Chevron */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {group.criticalCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70 tabular-nums">
                          {group.criticalCount} Kritis
                        </span>
                      )}
                      {group.warningCount > 0 && (
                        <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70 tabular-nums">
                          {group.warningCount} Tindak Lanjut
                        </span>
                      )}
                      {group.criticalCount === 0 && group.warningCount === 0 && group.infoCount > 0 && (
                        <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70 tabular-nums">
                          {group.infoCount} Pantauan
                        </span>
                      )}
                      {allDone && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Tuntas
                        </span>
                      )}

                      {!allDone && group.picPhone && (
                        <button
                          type="button"
                          onClick={(e) => handleRemindPicWa(group, e)}
                          title={`Ingatkan ${group.picName} (${group.pendingTasks.length} tugas) via WhatsApp`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-white hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/90 dark:border-emerald-800/70 transition-colors cursor-pointer"
                        >
                          <MessageCircle size={12} />
                          <span className="hidden sm:inline">WA</span>
                        </button>
                      )}

                      <span
                        className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400"
                        aria-hidden="true"
                      >
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </span>
                    </div>
                  </div>

                  {/* Drawer Rincian Tugas PIC (Muncul Hanya Saat Diklik) */}
                  {isExpanded && (
                    <div className="bg-slate-50/75 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-200/60 dark:divide-slate-800/60 pl-12 pr-3">
                      {group.tasks.map((task) => {
                        const completed = isTaskCompleted(task);
                        const subtitleClean = cleanSubtitle(task.subtitle);
                        const btnLabel = cleanActionLabel(task.actionLabel);

                        return (
                          <div
                            key={task.id}
                            className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={cn(
                                    'w-1.5 h-1.5 rounded-full shrink-0',
                                    completed ? 'bg-emerald-500' : URGENCY_DOT[task.urgency]
                                  )}
                                />
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                  {task.title}
                                </span>
                                <span className="text-[10px] font-medium text-slate-400">
                                  • {task.roleLabel}
                                </span>
                                <span
                                  className={cn(
                                    'px-1.5 py-0.2 rounded text-[10px] font-semibold border tabular-nums',
                                    completed
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                                      : URGENCY_BADGE[task.urgency]
                                  )}
                                >
                                  {task.countLabel}
                                </span>
                              </div>
                              {subtitleClean && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                  {subtitleClean}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
                              {task.progress && (
                                <div className="flex items-center gap-1.5 w-24" title={task.progress.label}>
                                  <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                                    <div
                                      className={cn(
                                        'h-full rounded-full',
                                        completed
                                          ? 'bg-emerald-500'
                                          : task.progress.variant === 'rose'
                                          ? 'bg-rose-500'
                                          : task.progress.variant === 'amber'
                                          ? 'bg-amber-500'
                                          : 'bg-indigo-500'
                                      )}
                                      style={{ width: `${Math.min(100, Math.max(0, task.progress.percent))}%` }}
                                    />
                                  </div>
                                  <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 w-7 text-right tabular-nums">
                                    {task.progress.percent}%
                                  </span>
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => navigate(task.targetPath)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white hover:bg-indigo-50 dark:bg-slate-900 dark:hover:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200/80 dark:border-indigo-800/70 transition-colors cursor-pointer"
                              >
                                <span>{btnLabel}</span>
                                <ArrowRight size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {groupedByPic.length > 12 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="w-full py-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-center gap-1 cursor-pointer"
          >
            {showAll ? (
              <>
                <ChevronUp size={13} />
                <span>Ringkas Daftar</span>
              </>
            ) : (
              <>
                <ChevronDown size={13} />
                <span>Tampilkan Semua ({groupedByPic.length} PIC)</span>
              </>
            )}
          </button>
        )}
      </HubCard>
    );
  }
);

GlobalActionHubControlTower.displayName = 'GlobalActionHubControlTower';
