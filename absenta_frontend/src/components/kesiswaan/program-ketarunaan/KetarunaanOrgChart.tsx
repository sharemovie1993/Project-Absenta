import React from 'react';
import { ShieldCheck, Plus, Edit3, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import type {
  KetarunaanPanitiaMember,
  KetarunaanExOfficio
} from '@/api/kesiswaan/programKetarunaan.api';

interface KetarunaanOrgChartProps {
  panitiaList: KetarunaanPanitiaMember[];
  exOfficio: {
    penanggung_jawab: KetarunaanExOfficio | null;
    pengarah: KetarunaanExOfficio | null;
  };
  onOpenAddModal: (defaultRoleType?: string) => void;
  onEditMember?: (member: KetarunaanPanitiaMember) => void;
  onDeleteMember?: (member: KetarunaanPanitiaMember) => void;
  canManage?: boolean;
}

interface OrgNodeCardProps {
  titleBadge: string;
  badgeColor: string;
  name?: string | null;
  nip?: string | null;
  foto?: string | null;
  subLabel?: string | null;
  icon?: React.ReactNode;
  isLeader?: boolean;
  isExOfficio?: boolean;
  onAdd?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  emptyText?: string;
}

const OrgNodeCard: React.FC<OrgNodeCardProps> = ({
  titleBadge,
  badgeColor,
  name,
  nip,
  foto,
  subLabel,
  icon,
  isLeader = false,
  isExOfficio = false,
  onAdd,
  onEdit,
  onDelete,
  emptyText = 'Belum Diploting',
}) => {
  if (!name) {
    return (
      <div className="w-56 p-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-center space-y-1.5 shadow-2xs">
        <span className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold ${badgeColor}`}>
          {titleBadge}
        </span>
        <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">{emptyText}</p>
        {onAdd && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAdd}
            className="text-[10px] h-6 px-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50"
          >
            <Plus size={11} className="mr-0.5" />
            Ploting
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-60 sm:w-64 p-3.5 rounded-2xl border transition-all shadow-2xs text-left ${
        isLeader
          ? 'bg-gradient-to-br from-amber-500/10 via-rose-500/5 to-white dark:from-amber-950/40 dark:to-slate-900 border-amber-300 dark:border-amber-700/60 ring-2 ring-amber-400/20 shadow-md'
          : isExOfficio
          ? 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
          : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800/80">
        <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider ${badgeColor}`}>
          {titleBadge}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              title="Ubah penugasan"
              className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
            >
              <Edit3 size={12} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              title="Hapus dari struktur"
              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 size={12} />
            </button>
          )}
          {icon && <span className="text-sm">{icon}</span>}
        </div>
      </div>

      <div className="flex items-start gap-2.5">
        <PersonPhoto
          name={name}
          foto={foto}
          variant="circle"
          size="md"
          className={
            isLeader
              ? 'border-2 border-amber-400 dark:border-amber-600 shadow-2xs'
              : isExOfficio
              ? 'border-2 border-slate-300 dark:border-slate-600 shadow-2xs'
              : 'border-2 border-rose-200 dark:border-rose-800 shadow-2xs'
          }
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate leading-tight">
            {name}
          </p>
          <p className="text-[10px] text-slate-400 font-mono">
            NIP: {nip && nip !== '-' ? nip : 'Non-PNS / Staf'}
          </p>
          {subLabel && (
            <p className="text-[10px] text-rose-600 dark:text-rose-400 font-medium truncate pt-0.5">
              {subLabel}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export const KetarunaanOrgChart: React.FC<KetarunaanOrgChartProps> = ({
  panitiaList,
  exOfficio,
  onOpenAddModal,
  onEditMember,
  onDeleteMember,
  canManage = true,
}) => {
  const ketua = panitiaList.find(p => p.is_leader || p.assignment_flag === 'KETUA');
  const wakilList = panitiaList.filter(p => p.assignment_flag === 'WAKIL_KETUA');
  const sekretarisList = panitiaList.filter(p => p.assignment_flag === 'SEKRETARIS');
  const bendaharaList = panitiaList.filter(p => p.assignment_flag === 'BENDAHARA');
  const korlapList = panitiaList.filter(p => p.assignment_flag === 'KORLAP');
  const disiplinList = panitiaList.filter(p => p.assignment_flag === 'SEKSI_DISIPLIN');
  const pengujiList = panitiaList.filter(p => p.assignment_flag === 'PENGUJI_FISIK');
  const coreFlags = ['KETUA', 'WAKIL_KETUA', 'SEKRETARIS', 'BENDAHARA', 'KORLAP', 'SEKSI_DISIPLIN', 'PENGUJI_FISIK'];
  // Semua anggota di luar peran inti tetap tampil (tidak ada yang tersembunyi)
  const poskoList = panitiaList.filter(
    p => p.assignment_flag === 'PEMBINA_POS' || (!p.is_leader && !coreFlags.includes(p.assignment_flag))
  );

  const cardActions = (m: KetarunaanPanitiaMember) => ({
    onEdit: canManage && onEditMember ? () => onEditMember(m) : undefined,
    onDelete: canManage && onDeleteMember ? () => onDeleteMember(m) : undefined,
  });

  const renderLevelRow = (
    list: KetarunaanPanitiaMember[],
    cfg: { titleBadge: string; badgeColor: string; icon: string; emptyText: string; roleType: string }
  ) => {
    if (list.length === 0) {
      return (
        <OrgNodeCard
          titleBadge={cfg.titleBadge}
          badgeColor={cfg.badgeColor}
          icon={cfg.icon}
          emptyText={cfg.emptyText}
          onAdd={canManage ? () => onOpenAddModal(cfg.roleType) : undefined}
        />
      );
    }
    return (
      <div className="flex flex-col items-center gap-2">
        {list.map(m => (
          <OrgNodeCard
            key={m.id}
            titleBadge={cfg.titleBadge}
            badgeColor={cfg.badgeColor}
            name={m.nama_guru}
            nip={m.nip}
            foto={m.foto}
            subLabel={m.custom_title}
            icon={cfg.icon}
            {...cardActions(m)}
          />
        ))}
        {canManage && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenAddModal(cfg.roleType)}
            className="text-[10px] h-6 px-2 rounded-lg text-rose-600 hover:bg-rose-50"
          >
            <Plus size={11} className="mr-0.5" />
            Tambah
          </Button>
        )}
      </div>
    );
  };

  const renderSection = (
    list: KetarunaanPanitiaMember[],
    cfg: { icon: string; title: string; empty: string; roleType: string }
  ) => (
    <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <span>{cfg.icon}</span>
          <span>{cfg.title}</span>
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono font-bold text-rose-600 bg-rose-50 dark:bg-rose-950 px-1.5 py-0.5 rounded">
            {list.length}
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => onOpenAddModal(cfg.roleType)}
              title={`Tambah ${cfg.title}`}
              className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Plus size={12} />
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2">
        {list.length === 0 ? (
          <p className="text-[11px] text-slate-400 italic text-center py-2">{cfg.empty}</p>
        ) : (
          list.map(p => (
            <div
              key={p.id}
              className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 text-xs flex items-center gap-2"
            >
              <PersonPhoto name={p.nama_guru} foto={p.foto} variant="circle" size="sm" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-800 dark:text-slate-200 truncate">{p.nama_guru}</p>
                <p className="text-[10px] text-slate-400 font-mono">NIP: {p.nip || '-'}</p>
              </div>
              {canManage && (
                <div className="flex items-center gap-0.5 shrink-0">
                  {onEditMember && (
                    <button
                      type="button"
                      onClick={() => onEditMember(p)}
                      title="Ubah penugasan"
                      className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                    >
                      <Edit3 size={12} />
                    </button>
                  )}
                  {onDeleteMember && (
                    <button
                      type="button"
                      onClick={() => onDeleteMember(p)}
                      title="Hapus dari struktur"
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="p-4 sm:p-6 rounded-3xl bg-slate-50/50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 space-y-8 overflow-x-auto no-scrollbar">
      <div className="text-center max-w-lg mx-auto space-y-1">
        <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2">
          <ShieldCheck size={18} className="text-rose-600" />
          <span>Bagan Struktur Organisasi Korps Ketarunaan</span>
        </h4>
        <p className="text-xs text-slate-500">
          Hierarki komando pembinaan kedisiplinan taruna, apel upacara & penilaian 4 pilar
        </p>
      </div>

      <div className="flex flex-col items-center space-y-8 min-w-[700px]">
        {/* LEVEL 1: EX-OFFICIO (baca-saja, mengikuti Struktur Organisasi utama) */}
        <div className="flex items-center justify-center gap-6 sm:gap-12 relative">
          <OrgNodeCard
            titleBadge="Penanggung Jawab"
            badgeColor="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
            name={exOfficio.penanggung_jawab?.nama}
            nip={exOfficio.penanggung_jawab?.nip}
            foto={exOfficio.penanggung_jawab?.foto}
            subLabel="Kepala Sekolah"
            icon="🏛️"
            isExOfficio
            emptyText="Kepala Sekolah Terpilih"
          />
          <OrgNodeCard
            titleBadge="Pengarah & Penasihat"
            badgeColor="bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800"
            name={exOfficio.pengarah?.nama}
            nip={exOfficio.pengarah?.nip}
            foto={exOfficio.pengarah?.foto}
            subLabel="Wakil Kepala Sekolah Bidang Kesiswaan"
            icon="🎓"
            isExOfficio
            emptyText="Waka Kesiswaan Terpilih"
          />
        </div>

        <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />

        {/* LEVEL 2: KETUA PEMBINA TARUNA */}
        <div className="flex flex-col items-center">
          <OrgNodeCard
            titleBadge="Ketua Pelaksana Ketarunaan"
            badgeColor="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-extrabold"
            name={ketua?.nama_guru}
            nip={ketua?.nip}
            foto={ketua?.foto}
            subLabel={ketua?.custom_title || 'Ketua Pembina Taruna'}
            icon="👑"
            isLeader
            onAdd={canManage ? () => onOpenAddModal('KETUA') : undefined}
            {...(ketua ? cardActions(ketua) : {})}
            emptyText="Belum Ada Ketua Pembina"
          />
        </div>

        <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />

        {/* LEVEL 3: WAKIL, SEKRETARIS & BENDAHARA */}
        <div className="flex flex-wrap items-start justify-center gap-4 sm:gap-6">
          {renderLevelRow(wakilList, {
            titleBadge: 'Wakil Ketua / Operasional',
            badgeColor: 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800',
            icon: '⭐',
            emptyText: 'Belum Ada Wakil Ketua',
            roleType: 'WAKIL_KETUA',
          })}
          {renderLevelRow(sekretarisList, {
            titleBadge: 'Sekretaris & Administrasi',
            badgeColor: 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800',
            icon: '📝',
            emptyText: 'Belum Ada Sekretaris',
            roleType: 'SEKRETARIS',
          })}
          {renderLevelRow(bendaharaList, {
            titleBadge: 'Bendahara & Logistik',
            badgeColor: 'bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800',
            icon: '💰',
            emptyText: 'Belum Ada Bendahara',
            roleType: 'BENDAHARA',
          })}
        </div>

        <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />

        {/* LEVEL 4: SEKSI LAPANGAN & PENGUJI */}
        <div className="w-full space-y-4">
          <div className="text-center">
            <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              Seksi Lapangan & Penguji Kesamaptaan Taruna
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {renderSection(korlapList, { icon: '📢', title: 'Pelatih PBB & Korlap', empty: 'Belum ada pelatih', roleType: 'KORLAP' })}
            {renderSection(disiplinList, { icon: '🛡️', title: 'Kedisiplinan & Tatib', empty: 'Belum ada seksi tatib', roleType: 'SEKSI_DISIPLIN' })}
            {renderSection(pengujiList, { icon: '🏃', title: 'Penguji Kesamaptaan', empty: 'Belum ada penguji fisik', roleType: 'PENGUJI_FISIK' })}
            {renderSection(poskoList, { icon: '🚩', title: 'Pembina Posko', empty: 'Belum ada pembina posko', roleType: 'PEMBINA_POS' })}
          </div>
        </div>
      </div>
    </div>
  );
};
