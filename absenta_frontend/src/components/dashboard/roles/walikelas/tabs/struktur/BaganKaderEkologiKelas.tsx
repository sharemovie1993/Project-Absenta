import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Crown,
  Droplets,
  Leaf,
  Loader2,
  Megaphone,
  Plus,
  Recycle,
  Search,
  ShieldCheck,
  Sparkles,
  Sprout,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ekologiApi, type EkologiKaderItem } from '@/api/kesiswaan/ekologi.api';
import type { Siswa } from '@/types/academic';

export interface BaganKaderEkologiKelasProps {
  kelasId?: string;
  kelasNama?: string;
  waliKelasNama?: string;
  tahunPelajaranId?: string;
  tahunPelajaran?: string;
  studentsList: Siswa[];
  isLoadingStudents?: boolean;
}

type DivisiKey = 'KEBERSIHAN' | 'BANK_SAMPAH' | 'TAMAN' | 'ENERGI_AIR' | 'KAMPANYE' | 'UMUM';
type JabatanKey = 'KETUA' | 'KOORDINATOR_KELAS' | 'ANGGOTA';

interface PokjaConfig {
  divisi: Exclude<DivisiKey, 'UMUM'>;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  borderClass: string;
  headerBgClass: string;
  badgeClass: string;
}

const POKJA_DIVISIONS: PokjaConfig[] = [
  {
    divisi: 'KEBERSIHAN',
    title: 'Pokja Kebersihan & Sanitasi',
    subtitle: 'Drainase, kelas & sanitasi',
    icon: Sparkles,
    borderClass: 'border-sky-200 dark:border-sky-900/60',
    headerBgClass: 'bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
  },
  {
    divisi: 'BANK_SAMPAH',
    title: 'Pokja Bank Sampah 3R',
    subtitle: 'Pemilahan & kompos kelas',
    icon: Recycle,
    borderClass: 'border-teal-200 dark:border-teal-900/60',
    headerBgClass: 'bg-teal-50/80 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300',
    badgeClass: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300',
  },
  {
    divisi: 'TAMAN',
    title: 'Pokja Taman & Pohon Asuh',
    subtitle: 'Penanaman & penyiraman',
    icon: Sprout,
    borderClass: 'border-lime-200 dark:border-lime-900/60',
    headerBgClass: 'bg-lime-50/80 dark:bg-lime-950/40 text-lime-700 dark:text-lime-300',
    badgeClass: 'bg-lime-100 text-lime-700 dark:bg-lime-900/50 dark:text-lime-300',
  },
  {
    divisi: 'ENERGI_AIR',
    title: 'Pokja Air & Energi',
    subtitle: 'Hemat listrik, AC & keran',
    icon: Droplets,
    borderClass: 'border-cyan-200 dark:border-cyan-900/60',
    headerBgClass: 'bg-cyan-50/80 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300',
    badgeClass: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300',
  },
  {
    divisi: 'KAMPANYE',
    title: 'Pokja Kampanye & Inovasi',
    subtitle: 'Edukasi PRLH & publikasi',
    icon: Megaphone,
    borderClass: 'border-amber-200 dark:border-amber-900/60',
    headerBgClass: 'bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
    badgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
  },
];

const DIVISI_LABEL_MAP: Record<string, string> = {
  UMUM: 'Umum / Pimpinan Kader',
  KEBERSIHAN: 'Pokja Kebersihan & Sanitasi',
  BANK_SAMPAH: 'Pokja Bank Sampah 3R',
  TAMAN: 'Pokja Taman & Pohon Asuh',
  ENERGI_AIR: 'Pokja Air & Energi',
  KAMPANYE: 'Pokja Kampanye & Inovasi',
};

interface PickerTarget {
  title: string;
  divisi: DivisiKey;
  jabatan: JabatanKey;
}

export const BaganKaderEkologiKelas: React.FC<BaganKaderEkologiKelasProps> = React.memo(({
  kelasId,
  kelasNama = 'Kelas',
  waliKelasNama = 'Wali Kelas',
  tahunPelajaranId,
  tahunPelajaran = 'Aktif',
  studentsList = [],
  isLoadingStudents = false,
}) => {
  const queryClient = useQueryClient();

  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  const { data: kadersData, isLoading: loadingKaders } = useQuery({
    queryKey: ['ekologi-kaders', tahunPelajaranId, kelasId],
    queryFn: () =>
      ekologiApi.listKaders({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        kelas_id: kelasId || undefined,
      }),
    enabled: Boolean(kelasId),
  });

  const kaders = kadersData?.kaders || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-kaders'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-my-portal'] });
    queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
  };

  const removeMut = useMutation({
    mutationFn: (id: string) => ekologiApi.removeKader(id),
    onSuccess: () => {
      toast.success('Kader dihapus dari struktur kelas.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus kader.'),
  });

  // Peta siswa_id -> kader aktif sekarang agar terlihat saat memilih
  const existingKaderBySiswaId = useMemo(() => {
    const map = new Map<string, EkologiKaderItem>();
    kaders.forEach((k) => map.set(k.siswa_id, k));
    return map;
  }, [kaders]);

  // Koordinator Kader Kelas (KOORDINATOR_KELAS atau KETUA)
  const coordinators = useMemo(
    () => kaders.filter((k) => k.jabatan === 'KOORDINATOR_KELAS' || k.jabatan === 'KETUA'),
    [kaders]
  );

  // Anggota umum (jika ada divisi UMUM dengan jabatan ANGGOTA)
  const umumMembers = useMemo(
    () => kaders.filter((k) => k.divisi === 'UMUM' && k.jabatan === 'ANGGOTA'),
    [kaders]
  );

  const totalSiswaKelas = studentsList.length || kadersData?.total_siswa_aktif || 0;
  const totalKaderKelas = kaders.length;
  const targetMinimal = totalSiswaKelas > 0 ? Math.max(1, Math.ceil(totalSiswaKelas * 0.2)) : 1;
  const rasioKelas =
    totalSiswaKelas > 0 ? Math.round((totalKaderKelas / totalSiswaKelas) * 1000) / 10 : 0;
  const isTargetMet = rasioKelas >= 20;

  const openPicker = (target: PickerTarget) => {
    setPickerTarget(target);
    setSelectedStudentIds([]);
    setSearchQuery('');
  };

  const closePicker = () => {
    if (isSavingBatch) return;
    setPickerTarget(null);
    setSelectedStudentIds([]);
    setSearchQuery('');
  };

  const toggleStudentSelection = (siswaId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(siswaId) ? prev.filter((id) => id !== siswaId) : [...prev, siswaId]
    );
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return studentsList;
    return studentsList.filter(
      (s) =>
        s.nama_siswa.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q)
    );
  }, [studentsList, searchQuery]);

  const handleSaveSelection = async () => {
    if (!pickerTarget || selectedStudentIds.length === 0 || !kelasId) return;
    setIsSavingBatch(true);
    try {
      const results = await Promise.allSettled(
        selectedStudentIds.map((siswaId) =>
          ekologiApi.addKader({
            tahun_pelajaran_id: tahunPelajaranId || undefined,
            siswa_id: siswaId,
            kelas_id: kelasId,
            divisi: pickerTarget.divisi,
            jabatan: pickerTarget.jabatan,
          })
        )
      );

      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.length - succeeded;

      if (succeeded > 0) {
        toast.success(`${succeeded} siswa ditetapkan ke ${pickerTarget.title}.`);
        invalidateAll();
      }
      if (failed > 0) {
        toast.error(`${failed} siswa gagal disimpan.`);
      }

      if (failed === 0) {
        setPickerTarget(null);
        setSelectedStudentIds([]);
      }
    } finally {
      setIsSavingBatch(false);
    }
  };

  if (!kelasId) {
    return (
      <div className="py-12 text-center text-xs text-slate-400">
        Pilih kelas binaan terlebih dahulu untuk menyusun Struktur Kader Ekologi.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Banner Rasio Target 20% Adiwiyata Per Kelas */}
      <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white dark:from-emerald-950/30 dark:via-teal-950/20 dark:to-slate-900 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Leaf className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Bagan Struktur Kader Ekologi &amp; Adiwiyata — {kelasNama}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Terhubung langsung ke Modul Ekologi &amp; Portal Siswa. Standar Adiwiyata: minimal <strong>20% siswa</strong> per kelas (~{targetMinimal} siswa dari {totalSiswaKelas} siswa).
              </p>
            </div>
          </div>

          <Badge
            className={
              isTargetMet
                ? 'bg-emerald-600 text-white text-xs px-3 py-1'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200 text-xs px-3 py-1'
            }
          >
            {totalKaderKelas} / {totalSiswaKelas} Kader ({rasioKelas}%) {isTargetMet ? '✓ Ideal' : `· Kurang ${Math.max(0, targetMinimal - totalKaderKelas)}`}
          </Badge>
        </div>

        <div className="w-full h-2 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden border border-emerald-200/60 dark:border-emerald-900/40">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isTargetMet ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            style={{ width: `${Math.min(100, Math.round((rasioKelas / 20) * 100))}%` }}
          />
        </div>
      </div>

      {/* 2. Bagan Hierarki Organisasi Ekologi Kelas */}
      {loadingKaders ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <span>Memuat Struktur Kader Ekologi...</span>
        </div>
      ) : (
        <div className="flex flex-col items-center space-y-0">
          {/* LEVEL 1: PEMBINA / WALI KELAS */}
          <Card className="w-full max-w-sm p-3.5 rounded-2xl border-2 border-emerald-500/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-center shadow-xs">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider mb-1">
              <UserCheck className="w-3 h-3" />
              Pembina Ekologi Kelas
            </div>
            <p className="text-sm font-extrabold text-slate-900 dark:text-white">{waliKelasNama}</p>
            <p className="text-[11px] text-slate-500">
              Wali Kelas {kelasNama} • TP {tahunPelajaran}
            </p>
          </Card>

          {/* Vertical Connector */}
          <div className="w-0.5 h-6 bg-emerald-300 dark:bg-emerald-800" />

          {/* LEVEL 2: KOORDINATOR KADER EKOLOGI KELAS */}
          <Card className="w-full max-w-md p-3.5 rounded-2xl border-2 border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                  <Crown className="w-4 h-4" />
                </div>
                <div>
                  <h5 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
                    Koordinator Kader Ekologi Kelas
                  </h5>
                  <p className="text-[10.5px] text-slate-500">Penghubung antar 5 Pokja Adiwiyata kelas</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  openPicker({
                    title: 'Koordinator Kader Ekologi Kelas',
                    divisi: 'UMUM',
                    jabatan: 'KOORDINATOR_KELAS',
                  })
                }
                className="h-7 px-2.5 text-[11px] border-teal-300 text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300"
              >
                <Plus className="w-3 h-3 mr-1" />
                Pilih
              </Button>
            </div>

            {coordinators.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic text-center py-2 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                Belum ada koordinator dipilih (disarankan 1–2 siswa).
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {coordinators.map((c) => (
                  <div
                    key={c.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs"
                  >
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {c.Siswa?.nama_siswa || '-'}
                    </span>
                    <Badge className="bg-teal-600 text-white text-[9.5px]">
                      {c.jabatan === 'KETUA' ? 'Ketua' : 'Koordinator'}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => removeMut.mutate(c.id)}
                      disabled={removeMut.isPending}
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                      title="Hapus dari jabatan ini"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Branch Connectors to Level 3 */}
          <div className="w-0.5 h-6 bg-emerald-300 dark:bg-emerald-800" />
          <div className="hidden lg:block w-4/5 h-0.5 bg-emerald-200 dark:bg-emerald-900 mb-4" />

          {/* LEVEL 3: 5 POKJA / DIVISI PRLH */}
          <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 pt-1">
            {POKJA_DIVISIONS.map((pokja) => {
              const Icon = pokja.icon;
              const members = kaders.filter(
                (k) =>
                  k.divisi === pokja.divisi &&
                  k.jabatan !== 'KOORDINATOR_KELAS' &&
                  k.jabatan !== 'KETUA'
              );

              return (
                <Card
                  key={pokja.divisi}
                  className={`flex flex-col justify-between rounded-2xl border ${pokja.borderClass} overflow-hidden shadow-2xs`}
                >
                  <div>
                    <div className={`p-3 border-b ${pokja.borderClass} ${pokja.headerBgClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <h6 className="text-xs font-extrabold truncate">{pokja.title}</h6>
                        </div>
                        <Badge className={`${pokja.badgeClass} text-[10px] shrink-0`}>
                          {members.length}
                        </Badge>
                      </div>
                      <p className="text-[10.5px] opacity-80 mt-0.5">{pokja.subtitle}</p>
                    </div>

                    <div className="p-2.5 space-y-1.5 min-h-[92px]">
                      {members.length === 0 ? (
                        <div className="h-16 flex items-center justify-center text-[11px] text-slate-400 italic text-center px-2">
                          Belum ada anggota di Pokja ini
                        </div>
                      ) : (
                        members.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {m.Siswa?.nama_siswa || '-'}
                              </p>
                              <p className="text-[10px] font-mono text-slate-400">
                                {m.Siswa?.nis || '-'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeMut.mutate(m.id)}
                              disabled={removeMut.isPending}
                              className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer shrink-0"
                              title="Keluarkan dari Pokja"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 pt-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openPicker({
                          title: pokja.title,
                          divisi: pokja.divisi,
                          jabatan: 'ANGGOTA',
                        })
                      }
                      className="w-full h-8 text-[11px] font-bold border-dashed border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Tambah Anggota
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Fallback jika ada kader divisi UMUM berjabatan ANGGOTA */}
          {umumMembers.length > 0 && (
            <Card className="w-full mt-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Users className="w-4 h-4 text-slate-500" />
                Kader Umum / Lintas Pokja ({umumMembers.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {umumMembers.map((m) => (
                  <div
                    key={m.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs"
                  >
                    <span className="font-semibold">{m.Siswa?.nama_siswa || '-'}</span>
                    <button
                      type="button"
                      onClick={() => removeMut.mutate(m.id)}
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* 3. Modal Multi-Pilih Siswa Kelas Binaan */}
      <Modal
        isOpen={Boolean(pickerTarget)}
        onClose={closePicker}
        title={pickerTarget ? `Pilih Siswa — ${pickerTarget.title}` : 'Pilih Siswa'}
        description="Centang satu atau beberapa siswa kelas binaan untuk ditetapkan langsung ke dalam Kader Ekologi."
        size="lg"
      >
        <div className="p-4 sm:p-5 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama atau NIS siswa..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
            <span>
              Menampilkan {filteredStudents.length} dari {studentsList.length} siswa aktif
            </span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {selectedStudentIds.length} siswa dipilih
            </span>
          </div>

          {isLoadingStudents ? (
            <div className="py-10 text-center text-xs text-slate-400">Memuat daftar siswa kelas...</div>
          ) : filteredStudents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Tidak ada siswa ditemukan di kelas ini.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {filteredStudents.map((s) => {
                const checked = selectedStudentIds.includes(s.id);
                const existing = existingKaderBySiswaId.get(s.id);

                return (
                  <label
                    key={s.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudentSelection(s.id)}
                        className="rounded border-slate-300 text-emerald-600 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {s.nama_siswa}
                        </p>
                        <p className="text-[10.5px] font-mono text-slate-500">NIS: {s.nis || '-'}</p>
                      </div>
                    </div>

                    {existing && (
                      <Badge variant="outline" className="text-[10px] shrink-0 border-emerald-200 text-emerald-700 dark:text-emerald-300">
                        <ShieldCheck className="w-3 h-3 mr-1" />
                        Saat ini: {DIVISI_LABEL_MAP[existing.divisi] || existing.divisi}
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
              onClick={handleSaveSelection}
              disabled={selectedStudentIds.length === 0 || isSavingBatch}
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
                  Simpan ({selectedStudentIds.length} Siswa)
                </>
              )}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
});

BaganKaderEkologiKelas.displayName = 'BaganKaderEkologiKelas';
