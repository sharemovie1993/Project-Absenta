import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, Button, Badge, Modal, Input } from '@/components/ui';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { Label } from '@/components/ui/Label';
import {
  Users,
  ArrowLeftRight,
  Plus,
  CheckCircle2,
  XCircle,
  Calendar,
  ShieldCheck,
  AlertCircle,
  UserCheck,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import useConfirm from '@/hooks/useConfirm';
import { bpbkQueryKeys } from '@/api/bpbk.api';
import {
  bpbkPlotingApi,
  bpbkPlotingQueryKeys,
  type BkPlotingTeacher,
} from '@/api/bpbkPloting.api';
import { cn } from '@/lib/utils';

export const BpbkPlotingTab: React.FC = React.memo(() => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const filter = useAcademicFilter({
    enableTp: true,
    enableSearch: true,
    searchDebounceMs: 300,
  });
  const effectiveTpId = filter.values.tahunPelajaranId || undefined;

  const [subTab, setSubTab] = useState<'ploting' | 'delegasi'>('ploting');

  // Modal Ploting Kelas Binaan
  const [plotingModalOpen, setPlotingModalOpen] = useState(false);
  const [selectedGuruId, setSelectedGuruId] = useState('');
  const [selectedKelasIds, setSelectedKelasIds] = useState<string[]>([]);
  const [replaceForGuru, setReplaceForGuru] = useState(true);
  const [plotingCatatan, setPlotingCatatan] = useState('');

  // Modal Buat Delegasi
  const [delegasiModalOpen, setDelegasiModalOpen] = useState(false);
  const [guruUtamaId, setGuruUtamaId] = useState('');
  const [guruPenggantiId, setGuruPenggantiId] = useState('');
  const [delegasiAllClasses, setDelegasiAllClasses] = useState(true);
  const [delegasiKelasIds, setDelegasiKelasIds] = useState<string[]>([]);
  const [tanggalMulai, setTanggalMulai] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [tanggalSelesai, setTanggalSelesai] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toLocaleDateString('en-CA');
  });
  const [alasanDelegasi, setAlasanDelegasi] = useState('');

  const { data, isLoading, isError, error } = useQuery({
    queryKey: bpbkPlotingQueryKeys.overview(effectiveTpId),
    queryFn: () => bpbkPlotingApi.getOverview({ tahun_pelajaran_id: effectiveTpId }),
    staleTime: 60 * 1000,
    retry: 1,
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: bpbkPlotingQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: bpbkQueryKeys.all }),
    ]);
  };

  const assignMutation = useMutation({
    mutationFn: () =>
      bpbkPlotingApi.assignClasses({
        tahun_pelajaran_id: effectiveTpId || data?.tahun_pelajaran?.id,
        guru_id: selectedGuruId,
        kelas_ids: selectedKelasIds,
        replace_for_guru: replaceForGuru,
        catatan: plotingCatatan.trim() || null,
      }),
    onSuccess: async (res) => {
      toast.success(`Ploting kelas binaan berhasil disimpan (${res.assigned_count} kelas).`);
      setPlotingModalOpen(false);
      await invalidateAll();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
        || (err instanceof Error ? err.message : 'Gagal menyimpan ploting');
      toast.error(msg);
    },
  });

  const unassignMutation = useMutation({
    mutationFn: (kelasId: string) => bpbkPlotingApi.unassignClass(kelasId, effectiveTpId || data?.tahun_pelajaran?.id),
    onSuccess: async () => {
      toast.success('Ploting kelas berhasil dilepas.');
      await invalidateAll();
    },
    onError: () => toast.error('Gagal melepas ploting kelas.'),
  });

  const createDelegasiMutation = useMutation({
    mutationFn: () =>
      bpbkPlotingApi.createDelegasi({
        tahun_pelajaran_id: effectiveTpId || data?.tahun_pelajaran?.id,
        guru_utama_id: guruUtamaId,
        guru_pengganti_id: guruPenggantiId,
        kelas_ids: delegasiAllClasses ? [] : delegasiKelasIds,
        tanggal_mulai: tanggalMulai,
        tanggal_selesai: tanggalSelesai,
        alasan: alasanDelegasi.trim() || null,
      }),
    onSuccess: async () => {
      toast.success('Delegasi penanganan antar Guru BK berhasil dibuat.');
      setDelegasiModalOpen(false);
      setAlasanDelegasi('');
      setDelegasiKelasIds([]);
      await invalidateAll();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
        || (err instanceof Error ? err.message : 'Gagal membuat delegasi');
      toast.error(msg);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => bpbkPlotingApi.revokeDelegasi(id),
    onSuccess: async () => {
      toast.success('Delegasi BK telah dicabut. Cakupan data kembali normal.');
      await invalidateAll();
    },
    onError: () => toast.error('Gagal mencabut delegasi.'),
  });

  const bkTeachers = data?.bk_teachers || [];
  const classes = data?.classes || [];
  const delegations = data?.delegations || [];
  const myScope = data?.my_scope;

  const teacherChoices = bkTeachers;

  const filteredClasses = useMemo(() => {
    const q = String(filter.debouncedSearchQuery || '').trim().toLowerCase();
    if (!q) return classes;
    return classes.filter((c) =>
      c.nama_kelas.toLowerCase().includes(q) ||
      String(c.jurusan_nama || '').toLowerCase().includes(q) ||
      String(c.ploting?.guru_nama || '').toLowerCase().includes(q)
    );
  }, [classes, filter.debouncedSearchQuery]);

  const guruUtamaKelasBinaan = useMemo(() => {
    const found = bkTeachers.find((t) => t.id === guruUtamaId);
    return found?.kelas_binaan || [];
  }, [bkTeachers, guruUtamaId]);

  const openPlotingModal = (teacher?: BkPlotingTeacher) => {
    if (teacher) {
      setSelectedGuruId(teacher.id);
      setSelectedKelasIds(teacher.kelas_binaan?.map((k) => k.id) || []);
      setReplaceForGuru(true);
    } else {
      const firstId = teacherChoices[0]?.id || '';
      const firstTeacher = bkTeachers.find((t) => t.id === firstId);
      setSelectedGuruId(firstId);
      setSelectedKelasIds(firstTeacher?.kelas_binaan?.map((k) => k.id) || []);
      setReplaceForGuru(true);
    }
    setPlotingCatatan('');
    setPlotingModalOpen(true);
  };

  const openDelegasiModal = (preselectedGuruUtama?: string) => {
    const utama = preselectedGuruUtama || bkTeachers[0]?.id || '';
    const pengganti = bkTeachers.find((t) => t.id !== utama)?.id || '';
    setGuruUtamaId(utama);
    setGuruPenggantiId(pengganti);
    setDelegasiAllClasses(true);
    setDelegasiKelasIds([]);
    setAlasanDelegasi('');
    setDelegasiModalOpen(true);
  };

  const handleToggleKelas = (kelasId: string) => {
    setSelectedKelasIds((prev) =>
      prev.includes(kelasId) ? prev.filter((id) => id !== kelasId) : [...prev, kelasId]
    );
  };

  const handleRevoke = async (id: string, guruUtamaNama: string, guruPenggantiNama: string) => {
    const ok = await confirm({
      title: 'Cabut Delegasi Guru BK?',
      message: `Akses penanganan siswa dari ${guruUtamaNama} kepada ${guruPenggantiNama} akan diakhiri sekarang.`,
      confirmText: 'Ya, Cabut Delegasi',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (!ok) return;
    revokeMutation.mutate(id);
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-teal-600/10 via-indigo-500/10 to-purple-500/10 border border-teal-200/70 dark:border-teal-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] font-black bg-teal-600 text-white border-teal-600">
              DATA SCOPING BK
            </Badge>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Ploting Kelas Binaan &amp; Delegasi Antar Guru BK
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Atur pembagian rombel binaan per Guru BK serta delegasikan penanganan siswa secara sementara saat Guru BK utama cuti atau berhalangan.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => openPlotingModal()}
            className="text-xs font-bold gap-1.5"
          >
            <Users size={14} />
            <span>Atur Ploting Kelas</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => openDelegasiModal()}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
          >
            <ArrowLeftRight size={14} />
            <span>Buat Delegasi Cuti</span>
          </Button>
        </div>
      </div>

      {/* Toolbar Filter Akademik Terpadu (Tahun Pelajaran + Pencarian) */}
      <AcademicFilterToolbar
        {...filter.toolbarProps}
        className="shadow-2xs"
      />

      {isError && (
        <div className="p-3.5 rounded-2xl bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <strong>Gagal memuat data Ploting &amp; Delegasi BK:</strong>{' '}
            {(error as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
              (error instanceof Error ? error.message : 'Pastikan backend sudah di-deploy & tabel database sudah disinkronkan.')}
          </div>
        </div>
      )}

      {/* Banner Cakupan Delegasi Aktif untuk User Login */}
      {myScope && myScope.activeDelegationsIn.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-black text-indigo-950 dark:text-indigo-100">
              Delegasi Aktif Diterima ({myScope.delegatedKelasIds.length} Kelas Tambahan)
            </div>
            {myScope.activeDelegationsIn?.map((d) => (
              <div key={d.id} className="text-indigo-800 dark:text-indigo-200">
                Anda sedang menerima delegasi penanganan siswa dari <strong>{d.guru_utama_nama}</strong> ({d.kelas_count} kelas) untuk periode{' '}
                <strong className="font-mono">{d.tanggal_mulai}</strong> s.d. <strong className="font-mono">{d.tanggal_selesai}</strong>
                {d.alasan ? ` — "${d.alasan}"` : ''}.
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <Card className="p-3">
          <div className="text-[11px] font-bold text-slate-500">Total Rombel</div>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">{data?.stats?.total_kelas ?? 0} Kelas</div>
        </Card>
        <Card className="p-3 border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20">
          <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Sudah Diploting</div>
          <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{data?.stats?.plotted_kelas ?? 0} Kelas</div>
        </Card>
        <Card className="p-3 border-amber-200 bg-amber-50/40 dark:bg-amber-950/20">
          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">Belum Diploting</div>
          <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-0.5">{data?.stats?.unplotted_kelas ?? 0} Kelas</div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] font-bold text-slate-500">Tim Guru BK</div>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">{data?.stats?.total_bk_teachers ?? 0} Guru</div>
        </Card>
        <Card className="p-3 border-indigo-200 bg-indigo-50/40 dark:bg-indigo-950/20">
          <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">Delegasi Aktif</div>
          <div className="text-lg font-black text-indigo-700 dark:text-indigo-300 mt-0.5">{data?.stats?.active_delegations ?? 0} Sesi</div>
        </Card>
      </div>

      {/* Sub-tab Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('ploting')}
          className={cn(
            'px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all',
            subTab === 'ploting'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          )}
        >
          <Users size={14} />
          <span>Ploting Kelas Binaan</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('delegasi')}
          className={cn(
            'px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all',
            subTab === 'delegasi'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          )}
        >
          <ArrowLeftRight size={14} />
          <span>Delegasi Cuti Antar Guru BK</span>
          {(data?.stats?.active_delegations ?? 0) > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black">
              {data?.stats?.active_delegations}
            </span>
          )}
        </button>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Memuat data ploting &amp; delegasi BK...</div>
      ) : subTab === 'ploting' ? (
        <div className="space-y-4">
          {/* Kartu Beban Kelas Binaan per Guru BK */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {bkTeachers.length === 0 ? (
              <Card className="p-6 md:col-span-2 xl:col-span-3 text-center space-y-2">
                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Belum ada Guru BK yang diploting ke kelas binaan.
                </div>
                <p className="text-[11px] text-slate-500">
                  Klik <strong>Atur Ploting Kelas</strong> untuk menetapkan kelas binaan per Guru BK.
                </p>
              </Card>
            ) : (
              bkTeachers?.map((t) => (
                <Card
                  key={t.id}
                  className="p-0 overflow-hidden flex items-stretch min-h-[124px] hover:border-indigo-300 dark:hover:border-indigo-700 shadow-2xs hover:shadow-sm transition-all"
                >
                  {/* Kolom 1: Foto Guru Full Height (Bergaya Classroom) */}
                  <PersonPhoto
                    name={t.nama_guru}
                    foto={t.foto}
                    variant="portrait"
                    size="md"
                    badgeLabel={`${t.kelas_count} Kelas`}
                    className="w-24 sm:w-28 h-auto self-stretch rounded-none border-0 border-r border-slate-200/80 dark:border-slate-800 shadow-none shrink-0"
                    imgClassName="absolute inset-0 w-full h-full object-cover object-top"
                  />

                  {/* Kolom 2: Deskripsi, Kelas Binaan, & Aksi */}
                  <div className="min-w-0 flex-1 p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900 dark:text-white truncate">{t.nama_guru}</div>
                          <div className="text-[10px] text-slate-500 font-semibold truncate">{t.jabatan_bk}</div>
                        </div>
                        <Badge variant="outline" className="text-[10px] font-mono font-bold shrink-0">
                          {t.siswa_count} Siswa
                        </Badge>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {t.kelas_binaan.length === 0 ? (
                          <span className="text-[11px] italic text-slate-400">Belum ada kelas binaan</span>
                        ) : (
                          t.kelas_binaan?.map((k) => (
                            <span
                              key={k.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-bold"
                            >
                              {k.nama_kelas}
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openPlotingModal(t)}
                        className="flex-1 h-7 text-[11px] font-bold"
                      >
                        Atur Kelas
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openDelegasiModal(t.id)}
                        className="h-7 px-2.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        title="Delegasikan kelas binaan guru ini saat cuti"
                      >
                        <ArrowLeftRight size={12} className="mr-1" />
                        Delegasikan
                      </Button>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>

          {/* Tabel Matriks Semua Kelas */}
          <Card className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Daftar Pemetaan Seluruh Rombel ({filteredClasses.length})
              </div>
              {data?.tahun_pelajaran?.tahun && (
                <Badge variant="outline" className="text-[10px] font-bold self-start sm:self-center">
                  TP {data.tahun_pelajaran.tahun}
                </Badge>
              )}
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-2.5">Kelas &amp; Jurusan</th>
                    <th className="px-3 py-2.5 text-center">Siswa</th>
                    <th className="px-3 py-2.5">Guru BK Pembina</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredClasses?.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="px-3 py-2">
                        <div className="font-bold text-slate-900 dark:text-white">{c.nama_kelas}</div>
                        <div className="text-[10px] text-slate-400">{c.jurusan_nama || `Tingkat ${c.tingkat}`}</div>
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                        {c.siswa_count}
                      </td>
                      <td className="px-3 py-2">
                        {c.ploting ? (
                          <div className="flex items-center gap-2">
                            <PersonPhoto name={c.ploting.guru_nama} foto={c.ploting.guru_foto} variant="circle" size="sm" />
                            <div>
                              <div className="font-bold text-slate-800 dark:text-slate-100">{c.ploting.guru_nama}</div>
                              {c.ploting.catatan && (
                                <div className="text-[10px] text-slate-400">{c.ploting.catatan}</div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <Badge variant="warning" className="text-[10px]">Belum Diploting</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {c.ploting && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={unassignMutation.isPending}
                            onClick={() => unassignMutation.mutate(c.id)}
                            className="h-7 px-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Lepas ploting kelas ini"
                          >
                            <Trash2 size={13} />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : (
        /* SUBTAB 2: DELEGASI ANTAR GURU BK */
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                Riwayat &amp; Delegasi Aktif Antar Guru BK
              </h3>
              <p className="text-[11px] text-slate-500">
                Selama periode delegasi aktif, Guru BK Pengganti otomatis memperoleh data scoping ke kelas binaan Guru BK Utama.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => openDelegasiModal()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
            >
              <Plus size={14} />
              <span>Buat Delegasi</span>
            </Button>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2.5">Guru BK Utama (Cuti)</th>
                  <th className="px-3 py-2.5">Guru BK Pengganti</th>
                  <th className="px-3 py-2.5">Cakupan Kelas</th>
                  <th className="px-3 py-2.5">Periode</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {delegations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-slate-400">
                      Belum ada delegasi antar Guru BK. Klik &ldquo;Buat Delegasi&rdquo; bila ada Guru BK yang sedang cuti.
                    </td>
                  </tr>
                ) : (
                  delegations?.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <PersonPhoto name={d.guru_utama.nama_guru} foto={d.guru_utama.foto} variant="circle" size="sm" />
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{d.guru_utama.nama_guru}</div>
                            {d.alasan && <div className="text-[10px] text-slate-400 line-clamp-1">{d.alasan}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <PersonPhoto name={d.guru_pengganti.nama_guru} foto={d.guru_pengganti.foto} variant="circle" size="sm" />
                          <span className="font-bold text-indigo-700 dark:text-indigo-300">{d.guru_pengganti.nama_guru}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-xs">
                        {d.is_all_classes && (
                          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 block mb-0.5">
                            Seluruh Kelas Binaan ({d.resolved_kelas_names.length})
                          </span>
                        )}
                        <div className="flex flex-wrap gap-1">
                          {d.resolved_kelas_names.slice(0, 4)?.map((kn) => (
                            <span key={kn} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                              {kn}
                            </span>
                          ))}
                          {d.resolved_kelas_names.length > 4 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500">
                              +{d.resolved_kelas_names.length - 4}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Calendar size={12} className="text-slate-400" />
                          <span>{d.tanggal_mulai}</span>
                        </div>
                        <div className="text-slate-400 pl-4">s.d. {d.tanggal_selesai}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {d.effective_status === 'ACTIVE' ? (
                          <Badge variant="success" className="text-[10px] font-black">AKTIF</Badge>
                        ) : d.effective_status === 'SCHEDULED' ? (
                          <Badge variant="warning" className="text-[10px] font-bold">TERJADWAL</Badge>
                        ) : d.effective_status === 'REVOKED' ? (
                          <Badge variant="danger" className="text-[10px]">DICABUT</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-slate-400">SELESAI</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {(d.effective_status === 'ACTIVE' || d.effective_status === 'SCHEDULED') && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={revokeMutation.isPending}
                            onClick={() => handleRevoke(d.id, d.guru_utama.nama_guru, d.guru_pengganti.nama_guru)}
                            className="h-7 px-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-bold"
                          >
                            <XCircle size={13} className="mr-1" />
                            Cabut
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal Atur Ploting Kelas Binaan */}
      <Modal
        isOpen={plotingModalOpen}
        onClose={() => !assignMutation.isPending && setPlotingModalOpen(false)}
        closeOnOutsideClick={false}
        size="lg"
        title="Atur Ploting Kelas Binaan Guru BK"
      >
        <div className="p-4 sm:p-5 space-y-4 text-xs">
          <div className="space-y-1">
            <Label className="text-xs font-bold">Pilih Guru BK *</Label>
            <select
              value={selectedGuruId}
              onChange={(e) => {
                const gid = e.target.value;
                setSelectedGuruId(gid);
                const found = bkTeachers.find((t) => t.id === gid);
                setSelectedKelasIds(found?.kelas_binaan?.map((k) => k.id) || []);
              }}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="">-- Pilih Guru BK (Struktur Organisasi BP/BK) --</option>
              {bkTeachers?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nama_guru} — {t.jabatan_bk}
                </option>
              ))}
            </select>
            {bkTeachers.length === 0 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                Belum ada guru yang terdaftar di Struktur Organisasi BP/BK. Tambahkan anggota di tab <strong>Organisasi</strong> terlebih dahulu.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold">Pilih Kelas Binaan ({selectedKelasIds.length} terpilih)</Label>
              <button
                type="button"
                onClick={() => setSelectedKelasIds([])}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Bersihkan Pilihan
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
              {classes?.map((k) => {
                const active = selectedKelasIds.includes(k.id);
                const ownedByOther = Boolean(k.ploting && k.ploting.guru_id !== selectedGuruId);
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => handleToggleKelas(k.id)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer',
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                        : ownedByOther
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-slate-700 dark:text-slate-300'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    )}
                  >
                    <div className="text-xs truncate">{active ? '✓ ' : ''}{k.nama_kelas}</div>
                    {ownedByOther && !active && (
                      <div className="text-[9px] text-amber-700 dark:text-amber-400 truncate">
                        Saat ini: {k.ploting?.guru_nama}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold">Catatan (Opsional)</Label>
            <Input
              value={plotingCatatan}
              onChange={(e) => setPlotingCatatan(e.target.value)}
              placeholder="Contoh: Pembina BK Kelas X & XI..."
              className="h-9 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" size="sm" onClick={() => setPlotingModalOpen(false)}>
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedGuruId || assignMutation.isPending}
              onClick={() => assignMutation.mutate()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
            >
              <CheckCircle2 size={14} />
              <span>{assignMutation.isPending ? 'Menyimpan...' : 'Simpan Ploting'}</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Buat Delegasi Antar Guru BK */}
      <Modal
        isOpen={delegasiModalOpen}
        onClose={() => !createDelegasiMutation.isPending && setDelegasiModalOpen(false)}
        closeOnOutsideClick={false}
        size="lg"
        title="Buat Delegasi Penanganan Antar Guru BK"
      >
        <div className="p-4 sm:p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Guru BK Utama (Cuti / Berhalangan) *</Label>
              <select
                value={guruUtamaId}
                onChange={(e) => {
                  setGuruUtamaId(e.target.value);
                  setDelegasiKelasIds([]);
                }}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="">-- Pilih Guru BK Utama --</option>
                {bkTeachers?.map((t) => (
                  <option key={t.id} value={t.id}>{t.nama_guru} ({t.kelas_count} kelas)</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Guru BK Pengganti (Penerima Delegasi) *</Label>
              <select
                value={guruPenggantiId}
                onChange={(e) => setGuruPenggantiId(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="">-- Pilih Guru BK Pengganti --</option>
                {bkTeachers
                  .filter((t) => t.id !== guruUtamaId)
                  ?.map((t) => (
                    <option key={t.id} value={t.id}>{t.nama_guru} ({t.jabatan_bk})</option>
                  ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Tanggal Mulai *</Label>
              <Input
                type="date"
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Tanggal Selesai *</Label>
              <Input
                type="date"
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Cakupan Kelas yang Didelegasikan</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDelegasiAllClasses(true)}
                className={cn(
                  'p-2.5 rounded-xl border text-left cursor-pointer transition-all',
                  delegasiAllClasses
                    ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                )}
              >
                Seluruh Kelas Binaan ({guruUtamaKelasBinaan.length} Kelas)
              </button>
              <button
                type="button"
                onClick={() => setDelegasiAllClasses(false)}
                className={cn(
                  'p-2.5 rounded-xl border text-left cursor-pointer transition-all',
                  !delegasiAllClasses
                    ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                )}
              >
                Pilih Kelas Spesifik
              </button>
            </div>

            {!delegasiAllClasses && (
              <div className="max-h-40 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
                {(guruUtamaKelasBinaan.length > 0 ? guruUtamaKelasBinaan : classes)?.map((k) => {
                  const active = delegasiKelasIds.includes(k.id);
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() =>
                        setDelegasiKelasIds((prev) =>
                          prev.includes(k.id) ? prev.filter((id) => id !== k.id) : [...prev, k.id]
                        )
                      }
                      className={cn(
                        'px-2.5 py-1.5 rounded-lg border text-xs font-semibold text-left truncate cursor-pointer',
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                      )}
                    >
                      {active ? '✓ ' : ''}{k.nama_kelas}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold">Alasan Delegasi (Opsional)</Label>
            <textarea
              rows={2}
              value={alasanDelegasi}
              onChange={(e) => setAlasanDelegasi(e.target.value)}
              placeholder="Contoh: Cuti melahirkan / Dinas luar pelatihan BK..."
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" size="sm" onClick={() => setDelegasiModalOpen(false)}>
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!guruUtamaId || !guruPenggantiId || createDelegasiMutation.isPending}
              onClick={() => createDelegasiMutation.mutate()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
            >
              <UserCheck size={14} />
              <span>{createDelegasiMutation.isPending ? 'Menyimpan...' : 'Aktifkan Delegasi'}</span>
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
});

BpbkPlotingTab.displayName = 'BpbkPlotingTab';
export default BpbkPlotingTab;
