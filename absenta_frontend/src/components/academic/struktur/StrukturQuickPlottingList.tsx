import React, { useMemo, useState } from 'react';
import { Search, UserPlus, Edit2, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { getRoleIcon } from './NodeDesigns';
import type { TopologyNodeData } from './types';

interface FlattenedSlot {
  node: TopologyNodeData;
  groupLabel: string;
  isUnassigned: boolean;
  roleCode: string;
}

interface StrukturQuickPlottingListProps {
  trees: Array<{ title?: string; tree: TopologyNodeData | null | undefined }>;
  onAction: (node: TopologyNodeData, actionType?: string, element?: HTMLElement | null) => void;
}

const MULTI_MEMBER_ROLES = new Set([
  'PEMBINA_ESKUL',
  'BPBK',
  'GERBANG',
  'WALIKELAS',
  'KAPROG',
  'KABENG'
]);

function flattenTreeSlots(
  node: TopologyNodeData | null | undefined,
  groupLabel: string,
  acc: FlattenedSlot[]
) {
  if (!node) return;
  const isActionNode = node.type === 'ACTION' || node.actionType === 'MEMBER_ADD';
  const isContainer = node.type === 'ROOT' || node.type === 'GROUP' || node.type === 'CATEGORY';
  const nextGroup = isContainer && node.label ? node.label : groupLabel;

  if (!isContainer && !isActionNode && (node.type === 'STRUCT' || node.type === 'MEMBER' || node.type === 'LEADER')) {
    const isUnassigned =
      Boolean(node.data?.isUnassigned) ||
      node.subLabel === 'Belum diisi' ||
      node.subLabel === 'Belum Diisi' ||
      node.subLabel === 'Belum Ditugaskan' ||
      String(node.id || '').startsWith('unassigned-');

    acc.push({
      node,
      groupLabel: nextGroup,
      isUnassigned,
      roleCode: String(node.data?.roleCode || '').toUpperCase()
    });
  }

  if (Array.isArray(node.children)) {
    node.children.forEach((child) => flattenTreeSlots(child, nextGroup, acc));
  }
}

export const StrukturQuickPlottingList: React.FC<StrukturQuickPlottingListProps> = ({
  trees,
  onAction
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNASSIGNED' | 'ASSIGNED'>('ALL');

  const allSlots = useMemo(() => {
    const acc: FlattenedSlot[] = [];
    trees.forEach(({ title, tree }) => {
      if (tree) flattenTreeSlots(tree, title || 'Struktur', acc);
    });
    return acc;
  }, [trees]);

  const counts = useMemo(() => {
    let unassigned = 0;
    let assigned = 0;
    allSlots.forEach((s) => {
      if (s.isUnassigned) unassigned++;
      else assigned++;
    });
    return { total: allSlots.length, unassigned, assigned };
  }, [allSlots]);

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSlots.filter((s) => {
      if (statusFilter === 'UNASSIGNED' && !s.isUnassigned) return false;
      if (statusFilter === 'ASSIGNED' && s.isUnassigned) return false;
      if (!q) return true;
      return (
        String(s.node.label || '').toLowerCase().includes(q) ||
        String(s.node.subLabel || '').toLowerCase().includes(q) ||
        String(s.groupLabel || '').toLowerCase().includes(q)
      );
    });
  }, [allSlots, searchQuery, statusFilter]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-900/60">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari jabatan, kelas, eskul, atau nama guru..."
            className="w-full pl-9 pr-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors',
              statusFilter === 'ALL'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
            )}
          >
            Semua ({counts.total})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('UNASSIGNED')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5',
              statusFilter === 'UNASSIGNED'
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-50'
            )}
          >
            <AlertCircle size={13} />
            Belum Terisi ({counts.unassigned})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('ASSIGNED')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5',
              statusFilter === 'ASSIGNED'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-50'
            )}
          >
            <CheckCircle2 size={13} />
            Terisi ({counts.assigned})
          </button>
        </div>
      </div>

      {/* List */}
      {filteredSlots.length === 0 ? (
        <div className="py-14 text-center text-xs font-semibold text-slate-400">
          Tidak ada jabatan yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {filteredSlots.map((slot) => {
            const { node, isUnassigned, groupLabel, roleCode } = slot;
            const isMemberType = node.type === 'MEMBER';
            const occupantName = isUnassigned
              ? null
              : isMemberType && node.subLabel && !node.label.includes(node.subLabel)
              ? node.subLabel
              : isMemberType
              ? node.label
              : node.subLabel;
            const canAddCompanion =
              !isUnassigned &&
              Boolean(node.data?.realStrukturId) &&
              MULTI_MEMBER_ROLES.has(roleCode);

            return (
              <div
                key={node.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
              >
                {/* Left: Position */}
                <div className="flex items-center gap-3 min-w-0 sm:w-[40%]">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                    {getRoleIcon(roleCode, 15)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {node.label}
                    </div>
                    <div className="text-[10.5px] font-medium text-slate-400 truncate">
                      {groupLabel}
                    </div>
                  </div>
                </div>

                {/* Middle: PersonPhoto + Occupant */}
                <div className="flex items-center gap-2.5 min-w-0 sm:flex-1">
                  {isUnassigned ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                      <AlertCircle size={12} />
                      Belum Ditugaskan
                    </span>
                  ) : (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PersonPhoto
                        name={occupantName}
                        foto={node.data?.foto}
                        variant="circle"
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {occupantName || '-'}
                        </div>
                        {node.data?.details && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {node.data.details}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Quick Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAction(node, 'EDIT', e.currentTarget);
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors',
                      isUnassigned
                        ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
                        : 'bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-indigo-950/50'
                    )}
                  >
                    {isUnassigned ? <UserPlus size={13} /> : <Edit2 size={13} />}
                    <span>{isUnassigned ? 'Tugaskan' : 'Ganti'}</span>
                  </button>

                  {canAddCompanion && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAction(
                          {
                            ...node,
                            id: `add-new-${node.id}`,
                            actionType: 'MEMBER_ADD',
                            parentStrukturId: node.data?.realStrukturId
                          },
                          'MEMBER_ADD',
                          e.currentTarget
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 transition-colors"
                      title="Tambah Pendamping / Anggota di Jabatan Ini"
                    >
                      <UserPlus size={13} />
                      <span className="hidden md:inline">Pendamping</span>
                    </button>
                  )}

                  {!isUnassigned && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAction(node, 'MEMBER_REMOVE', e.currentTarget);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Lepas dari Jabatan"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
