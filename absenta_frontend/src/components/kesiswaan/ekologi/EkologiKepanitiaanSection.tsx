import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Crown,
  Droplets,
  FileText,
  Loader2,
  Megaphone,
  Network,
  Plus,
  Recycle,
  Search,
  ShieldCheck,
  Sparkles,
  Sprout,
  Trash2,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { guruApi } from '@/api/academic.api';
import { ekologiApi, type EkologiPanitiaMember } from '@/api/kesiswaan/ekologi.api';

interface EkologiKepanitiaanSectionProps {
  canManageKepanitiaan?: boolean;
}

type EkologiRoleType =
  | 'KOORDINATOR'
  | 'WAKIL_KOORDINATOR'
  | 'SEKRETARIS'
  | 'BENDAHARA_BANK_SAMPAH'
  | 'POKJA_KEBERSIHAN'
  | 'POKJA_SAMPAH_3R'
  | 'POKJA_TANAMAN'
  | 'POKJA_AIR_ENERGI'
  | 'POKJA_KAMPANYE'
  | 'ANGGOTA_TIM';

interface SlotDefinition {
  roleType: EkologiRoleType;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  borderClass: string;
  headerBgClass: string;
  badgeClass: string;
  isLeaderSlot?: boolean;
}

const KOORDINATOR_SLOT: SlotDefinition = {
  roleType: 'KOORDINATOR',
  title: 'Koordinator Utama Ekologi & Adiwiyata',
  subtitle: 'Pemegang mandat KOORDINATOR_EKOLOGI · Pimpinan pelaksana GPBLHS sekolah',
  icon: Crown,
  borderClass: 'border-emerald-300 dark:border-emerald-800',
  headerBgClass: 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200',
  badgeClass: 'bg-emerald-600 text-white',
  isLeaderSlot: true,
};

const PENGURUS_INTI_SLOTS: SlotDefinition[] = [
  {
    roleType: 'WAKIL_KOORDINATOR',
    title: 'Wakil Koordinator / Ketua Harian',
    subtitle: 'Pendamping operasional & jadwal inspeksi',
    icon: UserCheck,
    borderClass: 'border-teal-200 dark:border-teal-900/60',
    headerBgClass: 'bg-teal-50/80 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200',
    badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200',
  },
  {
    roleType: 'SEKRETARIS',
    title: 'Sekretaris & Administrasi GPBLHS',
    subtitle: 'SK Tim, dokumentasi aksi & pelaporan Rapor',
    icon: FileText,
    borderClass: 'border-indigo-200 dark:border-indigo-900/60',
    headerBgClass: 'bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200',
  },
  {
    roleType: 'BENDAHARA_BANK_SAMPAH',
    title: 'Bendahara & Bank Sampah',
    subtitle: 'Pembukuan tabungan sampah 3R & nilai ekonomi',
    icon: Wallet,
    borderClass: 'border-amber-200 dark:border-amber-900/60',
    headerBgClass: 'bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
  },
];

const POKJA_SLOTS: SlotDefinition[] = [
  {
    roleType: 'POKJA_KEBERSIHAN',
    title: 'Pokja Kebersihan',
    subtitle: 'Drainase, toilet & kebersihan ruang',
    icon: Sparkles,
    borderClass: 'border-sky-200 dark:border-sky-900/60',
    headerBgClass: 'bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
  },
  {
    roleType: 'POKJA_SAMPAH_3R',
    title: 'Pokja Sampah 3R',
    subtitle: 'Pemilahan, daur ulang & kompos',
    icon: Recycle,
    borderClass: 'border-teal-200 dark:border-teal-900/60',
    headerBgClass: 'bg-teal-50/80 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300',
    badgeClass: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300',
  },
  {
    roleType: 'POKJA_TANAMAN',
    title: 'Pokja Tanaman',
    subtitle: 'Penanaman, TOGA & kebun sekolah',
    icon: Sprout,
    borderClass: 'border-lime-200 dark:border-lime-900/60',
    headerBgClass: 'bg-lime-50/80 dark:bg-lime-950/40 text-lime-700 dark:text-lime-300',
    badgeClass: 'bg-lime-100 text-lime-700 dark:bg-lime-900/50 dark:text-lime-300',
  },
  {
    roleType: 'POKJA_AIR_ENERGI',
    title: 'Pokja Air & Energi',
    subtitle: 'Konservasi air, listrik & AC/lampu',
    icon: Droplets,
    borderClass: 'border-cyan-200 dark:border-cyan-900/60',
    headerBgClass: 'bg-cyan-50/80 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300',
    badgeClass: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300',
  },
  {
    roleType: 'POKJA_KAMPANYE',
    title: 'Pokja Kampanye',
    subtitle: 'Edukasi PRLH & publikasi Adiwiyata',
    icon: Megaphone,
    borderClass: 'border-purple-200 dark:border-purple-900/60',
    headerBgClass: 'bg-purple-50/80 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300',
    badgeClass: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300',
  },
];

const ANGGOTA_TIM_SLOT: SlotDefinition = {
  roleType: 'ANGGOTA_TIM',
  title: 'Pembina Ekologi / Anggota Tim Adiwiyata Lapangan (PEMBINA_EKOLOGI)',
  subtitle: 'Guru pendamping lintas zona, penilai Green Class & pembina lapangan',
  icon: Users,
  borderClass: 'border-slate-200 dark:border-slate-800',
  headerBgClass: 'bg-slate-50/90 dark:bg-slate-900/60 text-slate-800 dark:text-slate-100',
  badgeClass: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
};

const CORE_FORMASI_SLOTS: SlotDefinition[] = [
  KOORDINATOR_SLOT,
  ...PENGURUS_INTI_SLOTS,
  ...POKJA_SLOTS,
];

const ROLE_TITLE_BY_TYPE: Record<string, string> = Object.fromEntries(
  [...CORE_FORMASI_SLOTS, ANGGOTA_TIM_SLOT].map((s) => [s.roleType, s.title])
);

export const EkologiKepanitiaanSection: React.FC<EkologiKepanitiaanSectionProps> = ({
  canManageKepanitiaan = true,
}) => {
  const queryClient = useQueryClient();

  const [pickerSlot, setPickerSlot] = useState<SlotDefinition | null>(null);
  const [selectedGuruIds, setSelectedGuruIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  const { data: kepanitiaan, isLoading } = useQuery({
    queryKey: ['ekologi-kepanitiaan'],
    queryFn: () => ekologiApi.getKepanitiaan(),
  });

  const { data: guruRes, isLoading: loadingGuru } = useQuery({
    queryKey: ['guru-list-ekologi-kepanitiaan'],
    queryFn: () => guruApi.getAll({ limit: 500 }),
    enabled: canManageKepanitiaan,
    staleTime: 5 * 60 * 1000,
  });

  const gurus = guruRes?.data || [];
  const exOfficio = kepanitiaan?.ex_officio;
  const panitia = kepanitiaan?.panitia || [];

  const membersByRoleType = useMemo(() => {
    const map = new Map<string, EkologiPanitiaMember[]>();
    for (const m of panitia) {
      const key = m.role_type || (m.is_leader ? 'KOORDINATOR' : 'ANGGOTA_TIM');
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }
    return map;
  }, [panitia]);

  const existingByGuruId = useMemo(() => {
    const map = new Map<string, EkologiPanitiaMember>();
    for (const m of panitia) {
      if (m.guru_id) map.set(m.guru_id, m);
    }
    return map;
  }, [panitia]);

  const filledCoreSlotsCount = useMemo(
    () => CORE_FORMASI_SLOTS.filter((s) => (membersByRoleType.get(s.roleType)?.length || 0) > 0).length,
    [membersByRoleType]
  );

  const formasiPct = Math.round((filledCoreSlotsCount / CORE_FORMASI_SLOTS.length) * 100);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-kepanitiaan'] });
    queryClient.invalidateQueries({ queryKey: ['strukturTree'] });
  };

  const removeMut = useMutation({
    mutationFn: (id: string) => ekologiApi.removePanitia(id),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Anggota dikeluarkan dari slot kepanitiaan.');
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus anggota tim.'),
  });

  const openPicker = (slot: SlotDefinition) => {
    setPickerSlot(slot);
    setSelectedGuruIds([]);
    setSearchQuery('');
    setCustomTitle('');
  };

  const closePicker = () => {
    if (isSavingBatch) return;
    setPickerSlot(null);
    setSelectedGuruIds([]);
    setSearchQuery('');
    setCustomTitle('');
  };

  const toggleGuruSelection = (guruId: string) => {
    setSelectedGuruIds((prev) =>
      prev.includes(guruId) ? prev.filter((id) => id !== guruId) : [...prev, guruId]
    );
  };

  const filteredGurus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return gurus;
    return gurus.filter(
      (g) =>
        g.nama_guru.toLowerCase().includes(q) ||
        (g.nip || '').toLowerCase().includes(q)
    );
  }, [gurus, searchQuery]);

  const handleSaveSlotSelection = async () => {
    if (!pickerSlot || selectedGuruIds.length === 0) return;
    setIsSavingBatch(true);
    try {
      const results = await Promise.allSettled(
        selectedGuruIds.map((guruId) =>
          ekologiApi.assignPanitia({
            guru_id: guruId,
            role_type: pickerSlot.roleType,
            custom_title: customTitle.trim() || undefined,
          })
        )
      );
      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.length - succeeded;

      if (succeeded > 0) {
        toast.success(`${succeeded} guru ditetapkan ke slot ${pickerSlot.title} (Dashboard Ekologi aktif).`);
        invalidate();
      }
      if (failed > 0) {
        toast.error(`${failed} guru gagal disimpan.`);
      }
      if (failed === 0) {
        setPickerSlot(null);
        setSelectedGuruIds([]);
        setCustomTitle('');
      }
    } finally {
      setIsSavingBatch(false);
    }
  };

  const renderMemberRow = (m: EkologiPanitiaMember, slot: SlotDefinition) => (
    <div
      key={m.id}
      className="flex items-center justify-between gap-1.5 px-1.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60"
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <PersonPhoto
          name={m.nama}
          foto={m.foto}
          variant="circle"
          size="sm"
          className="w-7 h-7 text-[10px] border-emerald-200 dark:border-emerald-800 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0">
            <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
              {m.nama}
            </p>
            <span title="Dashboard Ekologi Aktif" className="shrink-0">
              <ShieldCheck className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
            </span>
          </div>
          <p className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate leading-tight">
            {m.custom_title !== slot.title ? m.custom_title : m.nip ? `NIP: ${m.nip}` : m.position_code}
          </p>
        </div>
      </div>
      {canManageKepanitiaan && (
        <button
          type="button"
          onClick={() => removeMut.mutate(m.id)}
          disabled={removeMut.isPending}
          className="p-0.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer shrink-0"
          title="Kosongkan dari slot ini"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      )}
    </div>
  );

  const renderSlotCard = (slot: SlotDefinition, isGridList = false) => {
    const Icon = slot.icon;
    const members = membersByRoleType.get(slot.roleType) || [];

    return (
      <Card
        key={slot.roleType}
        noPadding
        className={`flex flex-col justify-between rounded-xl border ${slot.borderClass} overflow-hidden shadow-2xs`}
      >
        <div
          className={`px-2 py-1 border-b ${slot.borderClass} ${slot.headerBgClass} flex items-center justify-between gap-1`}
          title={slot.subtitle}
        >
          <div className="flex items-center gap-1 min-w-0">
            <Icon className="w-3 h-3 shrink-0" />
            <h6 className="text-[11px] font-extrabold truncate">{slot.title}</h6>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Badge className={`${slot.badgeClass} text-[9.5px] px-1.5 py-0 leading-4`}>
              {members.length}
            </Badge>
            {canManageKepanitiaan && (
              <button
                type="button"
                onClick={() => openPicker(slot)}
                className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-white/85 dark:bg-slate-800/90 border border-emerald-300/80 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                title={members.length > 0 ? `Tambah / ganti guru di ${slot.title}` : `Pilih guru untuk ${slot.title}`}
              >
                <Plus className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="p-1.5">
          {members.length === 0 ? (
            canManageKepanitiaan ? (
              <button
                type="button"
                onClick={() => openPicker(slot)}
                className="w-full h-9 flex items-center justify-center gap-1 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-[10px] font-medium text-slate-400 hover:border-emerald-400 hover:text-emerald-600 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors cursor-pointer px-2"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>Pilih Guru</span>
              </button>
            ) : (
              <div className="h-9 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-[10px] text-slate-400 italic text-center px-2">
                (Belum Ditentukan)
              </div>
            )
          ) : (
            <div
              className={
                isGridList
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5'
                  : 'space-y-1'
              }
            >
              {members.map((m) => renderMemberRow(m, slot))}
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-2">
      {/* 1. Status Strip Ringkas 1 Baris */}
      <div className="px-3 py-1.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/25 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Network className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              Struktur Kepanitiaan Ekologi &amp; Adiwiyata
            </h4>
            <span className="hidden xl:inline text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
              · Guru di slot ini otomatis memperoleh tab Dashboard Ekologi
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:block w-16 h-1.5 rounded-full bg-white dark:bg-slate-800 overflow-hidden border border-emerald-200/70 dark:border-emerald-900/50">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${formasiPct}%` }}
            />
          </div>
          <Badge className="bg-emerald-600 text-white text-[10px] px-2 py-0.5">
            {filledCoreSlotsCount}/{CORE_FORMASI_SLOTS.length} Slot ({formasiPct}%)
          </Badge>
          <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-emerald-300 text-emerald-700 dark:text-emerald-300">
            {panitia.length} Pengurus
          </Badge>
        </div>
      </div>

      {/* 2. Bagan Hierarki 1-Layar dengan PersonPhoto */}
      {isLoading ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          <span>Memuat Bagan Struktur Kepanitiaan...</span>
        </div>
      ) : (
        <div className="flex flex-col items-center space-y-0">
          {/* LEVEL 1: EX-OFFICIO PIMPINAN SEKOLAH */}
          <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-2">
            <Card
              noPadding
              className="px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20"
            >
              <div className="flex items-center gap-2.5">
                <PersonPhoto
                  name={exOfficio?.penanggung_jawab?.nama || 'Kepala Sekolah'}
                  foto={exOfficio?.penanggung_jawab?.foto}
                  variant="circle"
                  size="sm"
                  className="w-8 h-8 text-[10px] border-indigo-200 dark:border-indigo-800 shrink-0"
                />
                <div className="min-w-0 flex-1 text-left">
                  <span className="text-[9px] font-extrabold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 block leading-tight">
                    Penanggung Jawab (Ex-Officio)
                  </span>
                  <p className="text-[11.5px] font-extrabold text-slate-900 dark:text-white truncate leading-tight mt-0.5">
                    {exOfficio?.penanggung_jawab?.nama || '(Kepala Sekolah)'}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate leading-tight">Kepala Sekolah</p>
                </div>
              </div>
            </Card>

            <Card
              noPadding
              className="px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20"
            >
              <div className="flex items-center gap-2.5">
                <PersonPhoto
                  name={exOfficio?.pengarah?.nama || 'Waka Kesiswaan'}
                  foto={exOfficio?.pengarah?.foto}
                  variant="circle"
                  size="sm"
                  className="w-8 h-8 text-[10px] border-amber-200 dark:border-amber-800 shrink-0"
                />
                <div className="min-w-0 flex-1 text-left">
                  <span className="text-[9px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300 block leading-tight">
                    Pengarah Program (Ex-Officio)
                  </span>
                  <p className="text-[11.5px] font-extrabold text-slate-900 dark:text-white truncate leading-tight mt-0.5">
                    {exOfficio?.pengarah?.nama || '(Waka Kesiswaan)'}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate leading-tight">Waka Bidang Kesiswaan</p>
                </div>
              </div>
            </Card>

            <Card
              noPadding
              className="px-2.5 py-1.5 rounded-xl border border-teal-200 dark:border-teal-900/50 bg-teal-50/40 dark:bg-teal-950/20"
            >
              <div className="flex items-center gap-2.5">
                <PersonPhoto
                  name={exOfficio?.mitra_sarpras?.nama || 'Waka Sarpras'}
                  foto={exOfficio?.mitra_sarpras?.foto}
                  variant="circle"
                  size="sm"
                  className="w-8 h-8 text-[10px] border-teal-200 dark:border-teal-800 shrink-0"
                />
                <div className="min-w-0 flex-1 text-left">
                  <span className="text-[9px] font-extrabold uppercase tracking-wide text-teal-700 dark:text-teal-300 inline-flex items-center gap-1 leading-tight">
                    <Building2 className="w-2.5 h-2.5" /> Mitra Zona &amp; Sanitasi
                  </span>
                  <p className="text-[11.5px] font-extrabold text-slate-900 dark:text-white truncate leading-tight mt-0.5">
                    {exOfficio?.mitra_sarpras?.nama || '(Waka Sarpras)'}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate leading-tight">Waka Sarana &amp; Prasarana</p>
                </div>
              </div>
            </Card>
          </div>

          <div className="w-0.5 h-2 bg-emerald-300 dark:bg-emerald-800" />

          {/* LEVEL 2: KOORDINATOR UTAMA EKOLOGI */}
          <div className="w-full max-w-sm">{renderSlotCard(KOORDINATOR_SLOT)}</div>

          <div className="w-0.5 h-2 bg-emerald-300 dark:bg-emerald-800" />
          <div className="hidden md:block w-2/3 h-px bg-emerald-200 dark:bg-emerald-900" />

          {/* LEVEL 3: 3 PENGURUS INTI */}
          <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
            {PENGURUS_INTI_SLOTS.map((slot) => renderSlotCard(slot))}
          </div>

          <div className="w-0.5 h-2 bg-emerald-300 dark:bg-emerald-800" />
          <div className="hidden lg:block w-4/5 h-px bg-emerald-200 dark:bg-emerald-900" />

          {/* LEVEL 4: 5 KOORDINATOR POKJA PRLH */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
            {POKJA_SLOTS.map((slot) => renderSlotCard(slot))}
          </div>

          {/* LEVEL 5: PEMBINA LAPANGAN / ANGGOTA TIM */}
          <div className="w-full pt-1.5">{renderSlotCard(ANGGOTA_TIM_SLOT, true)}</div>
        </div>
      )}

      {/* 3. Modal Pilih Guru untuk Slot Terpilih */}
      <Modal
        isOpen={Boolean(pickerSlot)}
        onClose={closePicker}
        title={pickerSlot ? `Isi Slot — ${pickerSlot.title}` : 'Pilih Guru'}
        description="Centang satu atau beberapa guru untuk ditempatkan pada slot ini. Guru terpilih langsung memperoleh akses Dashboard Ekologi."
        size="lg"
      >
        <div className="p-4 sm:p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama atau NIP guru..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            <Input
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Label jabatan SK khusus (opsional)"
              className="h-9 text-xs rounded-xl"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
            <span>
              Menampilkan {filteredGurus.length} dari {gurus.length} guru
            </span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {selectedGuruIds.length} guru dipilih
            </span>
          </div>

          {loadingGuru ? (
            <div className="py-10 text-center text-xs text-slate-400">Memuat daftar guru...</div>
          ) : filteredGurus.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">Tidak ada guru ditemukan.</div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {filteredGurus.map((g) => {
                const checked = selectedGuruIds.includes(g.id);
                const existing = existingByGuruId.get(g.id);

                return (
                  <label
                    key={g.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2 cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGuruSelection(g.id)}
                        className="rounded border-slate-300 text-emerald-600 shrink-0"
                      />
                      <PersonPhoto
                        name={g.nama_guru}
                        foto={(g as { foto?: string | null }).foto}
                        variant="circle"
                        size="sm"
                        className="w-7 h-7 text-[10px] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {g.nama_guru}
                        </p>
                        <p className="text-[10.5px] font-mono text-slate-500">
                          {g.nip ? `NIP: ${g.nip}` : 'Guru / Pembina'}
                        </p>
                      </div>
                    </div>

                    {existing && (
                      <Badge
                        variant="outline"
                        className="text-[10px] shrink-0 border-emerald-200 text-emerald-700 dark:text-emerald-300"
                      >
                        Saat ini: {ROLE_TITLE_BY_TYPE[existing.role_type] || existing.custom_title}
                      </Badge>
                    )}
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={closePicker} disabled={isSavingBatch}>
              Batal
            </Button>
            <Button
              type="button"
              onClick={handleSaveSlotSelection}
              disabled={selectedGuruIds.length === 0 || isSavingBatch}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isSavingBatch ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                  Simpan ({selectedGuruIds.length} Guru)
                </>
              )}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
