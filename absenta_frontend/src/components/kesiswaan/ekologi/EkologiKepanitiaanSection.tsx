import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Crown,
  Leaf,
  Loader2,
  Network,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { guruApi } from '@/api/academic.api';
import { ekologiApi } from '@/api/kesiswaan/ekologi.api';

interface EkologiKepanitiaanSectionProps {
  canManageKepanitiaan?: boolean;
}

const ROLE_TYPE_OPTIONS = [
  { value: 'KOORDINATOR', label: 'Koordinator Utama Ekologi (KOORDINATOR_EKOLOGI)', group: 'PIMPINAN' },
  { value: 'WAKIL_KOORDINATOR', label: 'Wakil Koordinator / Ketua Harian', group: 'PIMPINAN' },
  { value: 'SEKRETARIS', label: 'Sekretaris & Administrasi GPBLHS', group: 'PIMPINAN' },
  { value: 'BENDAHARA_BANK_SAMPAH', label: 'Bendahara & Pengelola Bank Sampah', group: 'PIMPINAN' },
  { value: 'POKJA_KEBERSIHAN', label: 'Koordinator Pokja Kebersihan & Sanitasi', group: 'POKJA' },
  { value: 'POKJA_SAMPAH_3R', label: 'Koordinator Pokja Pengelolaan Sampah 3R', group: 'POKJA' },
  { value: 'POKJA_TANAMAN', label: 'Koordinator Pokja Penanaman & Kebun Asuh', group: 'POKJA' },
  { value: 'POKJA_AIR_ENERGI', label: 'Koordinator Pokja Konservasi Air & Energi', group: 'POKJA' },
  { value: 'POKJA_KAMPANYE', label: 'Koordinator Pokja Kampanye & Inovasi PRLH', group: 'POKJA' },
  { value: 'ANGGOTA_TIM', label: 'Pembina Ekologi / Anggota Tim Adiwiyata', group: 'POKJA' },
];

const PIMPINAN_ROLE_TYPES = new Set(['KOORDINATOR', 'WAKIL_KOORDINATOR', 'SEKRETARIS', 'BENDAHARA_BANK_SAMPAH']);

export const EkologiKepanitiaanSection: React.FC<EkologiKepanitiaanSectionProps> = ({
  canManageKepanitiaan = true,
}) => {
  const queryClient = useQueryClient();

  const [selectedGuruId, setSelectedGuruId] = useState('');
  const [roleType, setRoleType] = useState('POKJA_SAMPAH_3R');
  const [customTitle, setCustomTitle] = useState('');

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

  const guruOptions = useMemo(() => {
    const list = guruRes?.data || [];
    return list.map((g) => ({
      value: g.id,
      label: `${g.nama_guru}${g.nip ? ` (NIP: ${g.nip})` : ''}`,
    }));
  }, [guruRes?.data]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-kepanitiaan'] });
    queryClient.invalidateQueries({ queryKey: ['strukturTree'] });
  };

  const assignMut = useMutation({
    mutationFn: () =>
      ekologiApi.assignPanitia({
        guru_id: selectedGuruId,
        role_type: roleType,
        custom_title: customTitle.trim() || undefined,
      }),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Anggota Tim Ekologi ditetapkan.');
      setSelectedGuruId('');
      setCustomTitle('');
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menetapkan anggota Tim Ekologi.'),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => ekologiApi.removePanitia(id),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Anggota dikeluarkan dari Tim Ekologi.');
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus anggota tim.'),
  });

  const exOfficio = kepanitiaan?.ex_officio;
  const panitia = kepanitiaan?.panitia || [];

  const pimpinanTim = useMemo(
    () => panitia.filter((m) => m.is_leader || PIMPINAN_ROLE_TYPES.has(m.role_type)),
    [panitia]
  );

  const anggotaPokja = useMemo(
    () => panitia.filter((m) => !m.is_leader && !PIMPINAN_ROLE_TYPES.has(m.role_type)),
    [panitia]
  );

  return (
    <div className="space-y-4">
      {/* Info Banner Sinkronisasi Hak Akses Dashboard */}
      <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white dark:from-emerald-950/30 dark:via-teal-950/20 dark:to-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Network className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Struktur Organisasi Kepanitiaan Tim Adiwiyata &amp; GPBLHS
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Setiap guru yang didaftarkan di struktur ini otomatis tercatat di <strong>Struktur Organisasi Sekolah</strong> dan langsung memperoleh tab <strong>Dashboard Ekologi</strong> di akunnya.
            </p>
          </div>
        </div>
        <Badge className="bg-emerald-600 text-white text-xs">
          {panitia.length} Pengurus Aktif
        </Badge>
      </div>

      {/* Form Ploting Guru ke Kepanitiaan Ekologi */}
      {canManageKepanitiaan && (
        <Card className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-emerald-600" />
            <h5 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
              Tetapkan Guru / Pembina ke Tim Kepanitiaan Ekologi
            </h5>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-4 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Pilih Guru / Staf</label>
              <SearchableSelect
                value={selectedGuruId}
                onValueChange={setSelectedGuruId}
                options={guruOptions}
                placeholder="Cari nama atau NIP guru..."
                isLoading={loadingGuru}
              />
            </div>

            <div className="md:col-span-4 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Jabatan / Pokja Kepanitiaan</label>
              <select
                value={roleType}
                onChange={(e) => setRoleType(e.target.value)}
                className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
              >
                {ROLE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Nama Jabatan SK (Opsional)</label>
              <Input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Default sesuai posisi"
                className="h-10 text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <Button
                type="button"
                className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                disabled={!selectedGuruId || assignMut.isPending}
                onClick={() => assignMut.mutate()}
              >
                <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                {assignMut.isPending ? 'Menyimpan...' : 'Tetapkan Tim'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Bagan Struktur Organisasi Kepanitiaan */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <span>Memuat Struktur Kepanitiaan Ekologi...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Level 1: Ex-Officio Penanggung Jawab & Pengarah */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Card className="p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20">
              <span className="text-[10px] font-extrabold uppercase text-indigo-700 dark:text-indigo-300 block">
                Penanggung Jawab (Ex-Officio)
              </span>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                {exOfficio?.penanggung_jawab?.nama || '(Kepala Sekolah)'}
              </p>
              <p className="text-[11px] text-slate-500">Kepala Sekolah</p>
            </Card>

            <Card className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20">
              <span className="text-[10px] font-extrabold uppercase text-amber-700 dark:text-amber-300 block">
                Pengarah Program (Ex-Officio)
              </span>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                {exOfficio?.pengarah?.nama || '(Waka Kesiswaan)'}
              </p>
              <p className="text-[11px] text-slate-500">Waka Bidang Kesiswaan</p>
            </Card>

            <Card className="p-3.5 rounded-2xl border border-teal-200 dark:border-teal-900/50 bg-teal-50/40 dark:bg-teal-950/20">
              <span className="text-[10px] font-extrabold uppercase text-teal-700 dark:text-teal-300 flex items-center gap-1">
                <Building2 className="w-3 h-3" /> Mitra Zona &amp; Sanitasi
              </span>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                {exOfficio?.mitra_sarpras?.nama || '(Waka Sarpras)'}
              </p>
              <p className="text-[11px] text-slate-500">Waka Sarana &amp; Prasarana</p>
            </Card>
          </div>

          {/* Level 2: Pimpinan Inti Tim Ekologi */}
          <Card className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-emerald-600" />
                <h5 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
                  Pimpinan Inti &amp; Pengurus Harian Tim Adiwiyata ({pimpinanTim.length})
                </h5>
              </div>
              <span className="text-[11px] text-slate-500">Koordinator · Wakil · Sekretaris · Bendahara Bank Sampah</span>
            </div>

            {pimpinanTim.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                Belum ada pimpinan tim ditetapkan. Pilih guru pada form di atas dengan jabatan Koordinator / Sekretaris / Bendahara.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {pimpinanTim.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge className="bg-emerald-600 text-white text-[9.5px]">
                          {m.is_leader ? 'KOORDINATOR_EKOLOGI' : m.role_type}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <ShieldCheck className="w-3 h-3" /> Dashboard Aktif
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{m.nama}</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{m.custom_title}</p>
                      {m.nip && <p className="text-[10px] font-mono text-slate-400">NIP: {m.nip}</p>}
                    </div>

                    {canManageKepanitiaan && (
                      <button
                        type="button"
                        onClick={() => removeMut.mutate(m.id)}
                        disabled={removeMut.isPending}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer shrink-0"
                        title="Keluarkan dari kepanitiaan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Level 3: Koordinator Pokja PRLH & Tim Pembina Lapangan */}
          <Card className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-600" />
                <h5 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
                  Koordinator Pokja PRLH &amp; Pembina Lapangan ({anggotaPokja.length})
                </h5>
              </div>
              <span className="text-[11px] text-slate-500">Pemegang posisi PEMBINA_EKOLOGI</span>
            </div>

            {anggotaPokja.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                Belum ada koordinator Pokja / Pembina lapangan ditetapkan.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {anggotaPokja.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant="outline" className="text-[9.5px] border-teal-300 text-teal-700 dark:text-teal-300">
                          <Leaf className="w-2.5 h-2.5 mr-1" />
                          {m.role_type}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <UserCheck className="w-3 h-3" /> Dashboard Aktif
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{m.nama}</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{m.custom_title}</p>
                      {m.nip && <p className="text-[10px] font-mono text-slate-400">NIP: {m.nip}</p>}
                    </div>

                    {canManageKepanitiaan && (
                      <button
                        type="button"
                        onClick={() => removeMut.mutate(m.id)}
                        disabled={removeMut.isPending}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer shrink-0"
                        title="Keluarkan dari kepanitiaan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
