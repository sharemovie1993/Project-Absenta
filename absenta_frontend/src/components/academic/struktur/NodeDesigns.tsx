/**
 * NodeDesigns.tsx
 * Reusable visual components for different types of organizational nodes.
 */

import React from 'react';
import {
  Award,
  BookOpen,
  Users,
  Briefcase,
  Settings,
  ClipboardList,
  TrendingUp,
  HeartHandshake,
  Shield,
  UserCheck,
  Wrench,
  Coins,
  ClipboardCheck,
  Sparkles,
  Crown,
  UserPlus
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { STRUKTUR_CONFIG } from './StrukturConfig';

export const getRoleIcon = (roleCode: string, size = 16, className = '') => {
  const code = String(roleCode || '').toUpperCase();
  if (code === 'KEPALA_SEKOLAH') return <Award size={size} className={className} />;
  if (code === 'KURIKULUM') return <BookOpen size={size} className={className} />;
  if (code === 'KESISWAAN') return <Users size={size} className={className} />;
  if (code === 'HUBIN') return <Briefcase size={size} className={className} />;
  if (code === 'SARPRAS') return <Settings size={size} className={className} />;
  if (code === 'TU') return <ClipboardList size={size} className={className} />;
  if (code === 'BKK') return <TrendingUp size={size} className={className} />;
  if (code === 'BPBK') return <HeartHandshake size={size} className={className} />;
  if (code === 'GERBANG') return <Shield size={size} className={className} />;
  if (code === 'WALIKELAS') return <UserCheck size={size} className={className} />;
  if (code === 'PEMBINA_ESKUL') return <Sparkles size={size} className={className} />;
  if (['KAPROG', 'KABENG', 'TOOLMAN'].includes(code)) return <Wrench size={size} className={className} />;
  if (code === 'KOPERASI' || code.includes('KOP') || code === 'BENDAHARA_BOS' || code === 'BENDAHARA_BOPD') return <Coins size={size} className={className} />;
  if (['PETUGAS_KELAS', 'PETUGAS_ABSENSI'].includes(code)) return <ClipboardCheck size={size} className={className} />;
  return null;
};

interface NodeDesignProps {
  node: any;
  isUnassigned: boolean;
  isActionable?: boolean;
  isReadOnly?: boolean;
}

const getRoleAccent = (
  node: any,
  isStaff: boolean
): { bar: string; iconColor: string } => {
  const role = node.data?.roleCode;
  if (node.data?.tingkat) {
    const t = Number(node.data.tingkat);
    const remainder = (t - 1) % 3;
    if (remainder === 0) return { bar: 'bg-sky-500', iconColor: 'text-sky-600 dark:text-sky-400' };
    if (remainder === 1) return { bar: 'bg-violet-500', iconColor: 'text-violet-600 dark:text-violet-400' };
    return { bar: 'bg-rose-500', iconColor: 'text-rose-600 dark:text-rose-400' };
  }
  if (isStaff) return { bar: 'bg-slate-500', iconColor: 'text-slate-500 dark:text-slate-400' };
  if (role === 'KEPALA_SEKOLAH') return { bar: 'bg-gradient-to-r from-violet-600 to-indigo-600', iconColor: 'text-indigo-600 dark:text-indigo-400' };
  if (role === 'KURIKULUM') return { bar: 'bg-emerald-500', iconColor: 'text-emerald-600 dark:text-emerald-400' };
  if (role === 'KESISWAAN') return { bar: 'bg-amber-500', iconColor: 'text-amber-600 dark:text-amber-400' };
  if (role === 'PEMBINA_ESKUL') return { bar: 'bg-purple-500', iconColor: 'text-purple-600 dark:text-purple-400' };
  if (role === 'HUBIN') return { bar: 'bg-cyan-500', iconColor: 'text-cyan-600 dark:text-cyan-400' };
  if (role === 'SARPRAS') return { bar: 'bg-indigo-500', iconColor: 'text-indigo-600 dark:text-indigo-400' };
  if (role === 'TU' || role === 'TU_KEPALA') return { bar: 'bg-blue-500', iconColor: 'text-blue-600 dark:text-blue-400' };
  if (role === 'BENDAHARA_BOS') return { bar: 'bg-emerald-600', iconColor: 'text-emerald-600 dark:text-emerald-400' };
  if (role === 'BENDAHARA_BOPD') return { bar: 'bg-teal-600', iconColor: 'text-teal-600 dark:text-teal-400' };
  if (role === 'BKK') return { bar: 'bg-violet-500', iconColor: 'text-violet-600 dark:text-violet-400' };
  return { bar: 'bg-indigo-500', iconColor: 'text-indigo-600 dark:text-indigo-400' };
};

/**
 * LeadershipNode: Clean card design with thin role accent bar, compact role header, and PersonPhoto.
 */
export const LeadershipNode = React.memo<NodeDesignProps>(({ node }) => {
  const isLeader = node.data?.isLeader === true;
  const isStaff = !isLeader && (String(node.label || '').toUpperCase().startsWith('STAF') || Boolean(node.data?.assignmentFlag));
  const accent = getRoleAccent(node, isStaff);
  const icon = getRoleIcon(node.data?.roleCode, 13, cn('flex-shrink-0', accent.iconColor));

  return (
    <div className="flex flex-col w-full h-full relative bg-white dark:bg-slate-900">
      <div className={cn('h-1 w-full shrink-0', accent.bar)} />
      <div className="px-3 pt-1.5 pb-1 flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-800/40 pr-8">
        {isLeader && <Crown size={12} className="text-amber-500 flex-shrink-0" />}
        {icon}
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate leading-tight">
          {node.label}
        </span>
      </div>
      <div className="px-3 py-2 flex-1 flex items-center gap-2.5 min-w-0">
        <PersonPhoto
          name={node.subLabel}
          foto={node.data?.foto}
          variant="circle"
          size="sm"
        />
        <div className="min-w-0 flex-1 flex flex-col justify-center text-left">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate block leading-snug">
            {node.subLabel || '-'}
          </span>
          {node.data?.details && (
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate block leading-tight">
              {node.data.details}
            </span>
          )}
        </div>
      </div>
    </div>
  );
});

export const CategoryNode = React.memo<NodeDesignProps>(({ node }) => {
  const cfg = STRUKTUR_CONFIG.design.leadership;

  let categoryColor = 'bg-indigo-700 dark:bg-indigo-600';
  if (node.data?.tingkat) {
    const t = Number(node.data.tingkat);
    const remainder = (t - 1) % 3;
    if (remainder === 0) categoryColor = 'bg-sky-600 dark:bg-sky-500';
    else if (remainder === 1) categoryColor = 'bg-violet-600 dark:bg-violet-500';
    else categoryColor = 'bg-rose-600 dark:bg-rose-500';
  } else if (node.id?.includes('mgmt-group-1') || node.id?.includes('mgmt-group-2')) {
    categoryColor = 'bg-slate-700 dark:bg-slate-800 border border-slate-600/80 rounded-xl shadow-sm';
  } else if (node.data?.roleCode === 'KURIKULUM') {
    categoryColor = 'bg-emerald-600 dark:bg-emerald-500';
  } else if (node.data?.roleCode === 'KESISWAAN') {
    categoryColor = 'bg-amber-600 dark:bg-amber-500';
  } else if (node.data?.roleCode === 'PEMBINA_ESKUL') {
    categoryColor = 'bg-purple-600 dark:bg-purple-500';
  } else if (node.data?.roleCode === 'HUBIN') {
    categoryColor = 'bg-cyan-600 dark:bg-cyan-500';
  } else if (node.data?.roleCode === 'SARPRAS') {
    categoryColor = 'bg-indigo-600 dark:bg-indigo-500';
  } else if (node.data?.roleCode === 'TU') {
    categoryColor = 'bg-blue-600 dark:bg-blue-500';
  } else if (node.data?.roleCode === 'BKK') {
    categoryColor = 'bg-violet-600 dark:bg-violet-500';
  } else if (node.data?.roleCode === 'BENDAHARA_BOS') {
    categoryColor = 'bg-emerald-700 dark:bg-emerald-600';
  } else if (node.data?.roleCode === 'BENDAHARA_BOPD') {
    categoryColor = 'bg-teal-700 dark:bg-teal-600';
  }

  const icon = getRoleIcon(node.data?.roleCode, 18, 'text-white/90 mr-2 flex-shrink-0');
  return (
    <div className={cn(categoryColor, 'w-full h-[64px] rounded-xl flex items-center justify-center px-6 gap-2 shadow-xs')}>
      {icon}
      <span className={cn(cfg.colors.textTop, 'text-[10.5px] font-black uppercase tracking-widest block text-center leading-normal truncate')}>
        {node.label}
      </span>
    </div>
  );
});

/**
 * MemberNode: Clean rounded layout with PersonPhoto for staff and students.
 */
export const MemberNode = React.memo<NodeDesignProps>(({ node }) => {
  const cfg = STRUKTUR_CONFIG.design.member;
  const hasSeparateNameInSubLabel = Boolean(
    node.subLabel &&
    node.subLabel !== 'GLOBAL' &&
    !String(node.label || '').includes(String(node.subLabel || '').replace('TK. ', ''))
  );
  const personName =
    hasSeparateNameInSubLabel &&
    node.data?.roleCode !== 'WALIKELAS' &&
    node.data?.roleCode !== 'PETUGAS_KELAS'
      ? node.subLabel
      : node.label;

  return (
    <div className="flex items-center gap-2.5 w-full min-w-0 pr-6">
      <PersonPhoto
        name={personName}
        foto={node.data?.foto}
        variant="circle"
        size="sm"
      />
      <div className="flex flex-col min-w-0 flex-1 items-start text-left">
        <div className="flex items-center gap-1.5 w-full justify-start min-w-0">
          {node.data?.acronym && (
            <div className="text-[10px] px-1.5 py-0.5 rounded font-black uppercase bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 flex-shrink-0">
              {node.data.acronym}
            </div>
          )}
          <span className={cn(cfg.colors.textPrimary, 'text-xs font-bold truncate transition-colors')}>
            {node.label}
          </span>
        </div>
        {hasSeparateNameInSubLabel && (
          <span className={cn(cfg.colors.textSecondary, 'text-[10.5px] truncate leading-tight transition-colors font-medium mt-0.5')}>
            {node.subLabel}
          </span>
        )}
      </div>
    </div>
  );
});

/**
 * UnassignedNode: Calm placeholder for empty positions.
 */
export const UnassignedNode = React.memo<NodeDesignProps>(({ node, isReadOnly }) => {
  const isLeader = node.data?.isLeader === true;
  const isStaff = !isLeader && (String(node.label || '').toUpperCase().startsWith('STAF') || Boolean(node.data?.isSlot) || Boolean(node.data?.assignmentFlag));
  const accent = getRoleAccent(node, isStaff);
  const icon = getRoleIcon(node.data?.roleCode, 13, cn('flex-shrink-0', accent.iconColor));

  return (
    <div className={cn('flex flex-col w-full h-full bg-white dark:bg-slate-900', !isReadOnly && 'cursor-pointer group')}>
      <div className={cn('h-1 w-full shrink-0 opacity-75', accent.bar)} />
      <div className="px-3 pt-1.5 pb-1 flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-800/40">
        {isLeader && <Crown size={12} className="text-amber-500 flex-shrink-0" />}
        {icon}
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate leading-tight">
          {node.label}
        </span>
      </div>
      <div
        className={cn(
          'px-3 py-2 flex-1 w-full flex items-center gap-2.5 transition-colors',
          isReadOnly
            ? 'bg-slate-50/50 dark:bg-slate-900'
            : 'bg-blue-50/20 dark:bg-slate-900 group-hover:bg-blue-50/70 dark:group-hover:bg-blue-950/30'
        )}
      >
        <div
          className={cn(
            'w-8 h-8 rounded-full flex items-center justify-center shrink-0 border border-dashed transition-colors',
            isReadOnly
              ? 'border-slate-300 text-slate-400 dark:border-slate-700'
              : 'border-blue-400 bg-blue-50 text-blue-600 dark:border-blue-600 dark:bg-blue-950/40 dark:text-blue-400 group-hover:bg-blue-600 group-hover:text-white group-hover:border-solid'
          )}
        >
          <UserPlus size={14} />
        </div>
        <div className="min-w-0 flex-1 text-left">
          {isReadOnly ? (
            <span className="text-[11px] font-medium italic text-slate-400 dark:text-slate-500">
              Belum Ditugaskan
            </span>
          ) : (
            <>
              <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400 block truncate">
                Pilih / Tugaskan
              </span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate">
                Slot masih kosong
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

export const GroupNode = React.memo<NodeDesignProps>(({ node }) => {
  const cfg = STRUKTUR_CONFIG.design.group;
  const upperLabel = String(node.label || '').toUpperCase();
  const isKoperasi = upperLabel.includes('KOPERASI');
  const iconCode = isKoperasi ? 'KOPERASI' : upperLabel.replace(/\s+/g, '_');
  const icon = getRoleIcon(iconCode, 18, 'text-white/90 flex-shrink-0 filter drop-shadow-sm');

  return (
    <div className={cn('flex flex-row w-full h-full items-center justify-center p-4 gap-3 rounded-xl', cfg.colors.bg)}>
      {icon}
      <div className="flex flex-col items-start">
        {isKoperasi ? (
          <>
            <span className={cn(cfg.colors.text, 'text-[11px] font-black uppercase tracking-[0.15em] drop-shadow-sm leading-tight')}>
              STRUKTUR ORGANISASI
            </span>
            <span className={cn(cfg.colors.text, 'text-[11px] font-black uppercase tracking-[0.15em] drop-shadow-sm leading-tight')}>
              KOPERASI
            </span>
          </>
        ) : (
          <span className={cn(cfg.colors.text, 'text-[11px] font-black uppercase tracking-[0.15em] drop-shadow-sm')}>
            {node.label}
          </span>
        )}
        {node.subLabel && (
          <span className="text-[9px] font-bold text-white/60 uppercase tracking-widest mt-1">
            {node.subLabel}
          </span>
        )}
      </div>
    </div>
  );
});

LeadershipNode.displayName = 'LeadershipNode';
CategoryNode.displayName = 'CategoryNode';
MemberNode.displayName = 'MemberNode';
UnassignedNode.displayName = 'UnassignedNode';
GroupNode.displayName = 'GroupNode';
