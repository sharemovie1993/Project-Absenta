import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LogOut,
  LogIn,
  BookOpen,
  History,
  Printer,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Building,
  User,
  ArrowRight,
  FileCheck,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAcademicFilter, AcademicFilterToolbar } from '@/components/common/academic-filter';
import { SectionCard, Loader } from '@/components/ui';
import { getSiswaList, bulkUpdateStatus } from '@/api/academic/siswa.api';
import {
  mutasiApi,
  mutasiQueryKeys,
  type BukuRegisterEntry,
  type AgendaMutasiItem,
} from '@/api/correspondence/mutasi.api';
import { MutasiKeluarModal } from './MutasiKeluarModal';
import { MutasiMasukModal } from './MutasiMasukModal';
import { BukuRegisterPrintModal } from './BukuRegisterPrintModal';

export interface UniversalMutasiSiswaViewProps {
  jurusanId?: string;
  jurusanNama?: string;
  kelasId?: string;
  kelasNama?: string;
  tahunPelajaranId?: string;
  tahunAjaran?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

type ActiveTab = 'keluar' | 'masuk' | 'register' | 'agenda';

export const MutasiSiswaView: React.FC<UniversalMutasiSiswaViewProps> = React.memo(({
  jurusanId,
  jurusanNama,
  kelasId: propKelasId,
  tahunPelajaranId: propTpId,
  hideLayout = false,
  readOnly = false,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<ActiveTab>('keluar');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [agendaPage, setAgendaPage] = useState(1);
  const [agendaSearch, setAgendaSearch] = useState('');
  const [registerFilterTipe, setRegisterFilterTipe] = useState<'ALL' | 'MASUK' | 'KELUAR'>('ALL');
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);

  const reactivateMutation = useMutation({
    mutationFn: async (siswa: { id: string; nama_siswa: string }) => {
      setReactivatingId(siswa.id);
      return bulkUpdateStatus({
        ids: [siswa.id],
        status: 'AKTIF',
        tanggal: new Date(),
        keterangan: 'Pembatalan mutasi / pengaktifan kembali siswa melalui modul Mutasi',
      });
    },
    onSuccess: (_res, siswa) => {
      toast.success(`Status ${siswa.nama_siswa} berhasil diaktifkan kembali (AKTIF).`);
      queryClient.invalidateQueries({ queryKey: ['siswa-mutasi-keluar'] });
      queryClient.invalidateQueries({ queryKey: ['siswa'] });
      queryClient.invalidateQueries({ queryKey: ['buku-induk'] });
      queryClient.invalidateQueries({ queryKey: mutasiQueryKeys.all });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengaktifkan kembali siswa.');
    },
    onSettled: () => {
      setReactivatingId(null);
    },
  });

  const handleReactivateSiswa = (siswa: any) => {
    const ok = window.confirm(
      `Aktifkan kembali "${siswa.nama_siswa}" ke status AKTIF?\n\nGunakan fitur ini jika siswa batal pindah/keluar atau terjadi kesalahan mutasi.`
    );
    if (ok) {
      reactivateMutation.mutate({ id: siswa.id, nama_siswa: siswa.nama_siswa });
    }
  };

  // Modals state
  const [keluarSiswaId, setKeluarSiswaId] = useState<string | null>(null);
  const [isMasukModalOpen, setIsMasukModalOpen] = useState(false);
  const [isRegisterPrintOpen, setIsRegisterPrintOpen] = useState(false);

  // Unified Academic Filter
  const filter = useAcademicFilter({
    enableTp: true,
    enableKelas: !propKelasId,
    enableSearch: true,
    enableStatusSiswa: true,
    allowAllKelas: true,
    jurusanId,
    onFilterChange: () => setPage(1),
  });

  const effectiveTpId = propTpId || filter.values.tahunPelajaranId;
  const effectiveKelasId = propKelasId || filter.values.kelasId;
  const effectiveStatus = filter.values.statusSiswa || 'AKTIF';
  const effectiveSearch = filter.debouncedSearchQuery;

  // Selaras dengan Buku Induk: status arsip (Pindah/Keluar/Lulus/Nonaktif) dicari lintas tahun pelajaran
  const isArchiveStatus = effectiveStatus.toUpperCase() !== 'AKTIF';
  const queryTpId = isArchiveStatus ? '' : (effectiveTpId || '');

  // 1. Query Siswa (Untuk Tab Mutasi Keluar / Cek Arsip Status)
  const { data: siswaRes, isLoading: isSiswaLoading, refetch: refetchSiswa } = useQuery({
    queryKey: ['siswa-mutasi-keluar', {
      tp: queryTpId,
      kelas: effectiveKelasId,
      status: effectiveStatus,
      search: effectiveSearch,
      page,
      limit,
    }],
    queryFn: () =>
      getSiswaList(
        page,
        limit,
        effectiveSearch,
        effectiveKelasId || '',
        effectiveStatus || 'AKTIF',
        '',
        '',
        '',
        jurusanId || '',
        queryTpId,
        ''
      ),
    enabled: activeTab === 'keluar',
    staleTime: 2 * 60 * 1000,
  });

  const siswaList = siswaRes?.data ?? [];
  const siswaPagination = siswaRes?.pagination;

  // 1b. Query Counter Antrean Siswa TIDAK_AKTIF (Menunggu Eksekusi TU Administrasi)
  const { data: tidakAktifCountRes } = useQuery({
    queryKey: ['siswa-mutasi-tidak-aktif-count', { jurusanId: jurusanId || '', kelasId: effectiveKelasId || '' }],
    queryFn: () =>
      getSiswaList(
        1,
        1,
        '',
        effectiveKelasId || '',
        'TIDAK_AKTIF',
        '',
        '',
        '',
        jurusanId || '',
        '',
        ''
      ),
    enabled: activeTab === 'keluar',
    staleTime: 60 * 1000,
  });
  const tidakAktifCount = tidakAktifCountRes?.pagination?.total ?? 0;

  // 2. Query Buku Register Mutasi
  const { data: registerRes, isLoading: isRegisterLoading, refetch: refetchRegister } = useQuery({
    queryKey: mutasiQueryKeys.bukuRegister({
      tp: effectiveTpId,
      tipe: registerFilterTipe,
    }),
    queryFn: () =>
      mutasiApi.getBukuRegister({
        tahun_pelajaran_id: effectiveTpId,
        tipe: registerFilterTipe,
      }),
    enabled: activeTab === 'register' || activeTab === 'masuk',
    staleTime: 60 * 1000,
  });

  const registerData = registerRes?.data;
  const registerEntries: BukuRegisterEntry[] = registerData?.entries || [];
  const registerRekap = registerData?.rekap || { total_masuk: 0, total_keluar: 0, total_mutasi: 0 };

  // 3. Query Agenda Surat Mutasi
  const { data: agendaRes, isLoading: isAgendaLoading } = useQuery({
    queryKey: mutasiQueryKeys.agenda({
      page: agendaPage,
      search: agendaSearch,
    }),
    queryFn: () =>
      mutasiApi.getAgenda({
        page: agendaPage,
        limit: 15,
        search: agendaSearch || undefined,
      }),
    enabled: activeTab === 'agenda',
    staleTime: 60 * 1000,
  });

  const agendaList: AgendaMutasiItem[] = agendaRes?.data || [];
  const agendaPagination = agendaRes?.pagination;

  return (
    <div className="space-y-6">
      {/* Tab Navigation & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('keluar')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
              activeTab === 'keluar'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <LogOut size={16} />
            Mutasi Keluar
          </button>

          <button
            onClick={() => setActiveTab('masuk')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
              activeTab === 'masuk'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <LogIn size={16} />
            Mutasi Masuk
          </button>

          <button
            onClick={() => setActiveTab('register')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
              activeTab === 'register'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen size={16} />
            Buku Register Mutasi
          </button>

          <button
            onClick={() => setActiveTab('agenda')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
              activeTab === 'agenda'
                ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 shadow-md'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <History size={16} />
            Arsip Surat Mutasi
          </button>
        </div>

        {/* Action Button Right */}
        <div className="flex items-center gap-2">
          {activeTab === 'masuk' && !readOnly && (
            <button
              onClick={() => setIsMasukModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all"
            >
              <Plus size={15} />
              Terbitkan Surat Siswa Masuk
            </button>
          )}

          {activeTab === 'register' && (
            <button
              onClick={() => setIsRegisterPrintOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-all"
            >
              <Printer size={15} />
              Cetak Buku Register (Landscape)
            </button>
          )}
        </div>
      </div>

      {/* ─── TAB 1: MUTASI KELUAR ────────────────────────────────────────── */}
      {activeTab === 'keluar' && (
        <div className="space-y-4">
          {/* Banner Antrean Eksekusi TU untuk Siswa TIDAK_AKTIF */}
          {tidakAktifCount > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 font-black">
                  {tidakAktifCount}
                </div>
                <div>
                  <p className="font-bold text-amber-950 dark:text-amber-200">
                    {tidakAktifCount} Siswa Berstatus TIDAK AKTIF Menunggu Eksekusi TU
                  </p>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                    Siswa dinonaktifkan sementara (dengan catatan) dan belum diproses surat pindah / status keluar resminya.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const isCurrentlyViewing = effectiveStatus.toUpperCase() === 'TIDAK_AKTIF';
                  filter.setFilter('statusSiswa', isCurrentlyViewing ? 'AKTIF' : 'TIDAK_AKTIF');
                  setPage(1);
                }}
                className="shrink-0 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-colors cursor-pointer"
              >
                {effectiveStatus.toUpperCase() === 'TIDAK_AKTIF'
                  ? 'Kembali ke Siswa Aktif'
                  : `Lihat Antrean Tidak Aktif (${tidakAktifCount})`}
              </button>
            </div>
          )}

          <AcademicFilterToolbar {...filter.toolbarProps} />

          <SectionCard fullWidth noPadding className="overflow-hidden">
            {isSiswaLoading ? (
              <div className="py-20 flex justify-center items-center">
                <Loader size="lg" />
              </div>
            ) : siswaList.length === 0 ? (
              <div className="py-16 text-center text-slate-400 dark:text-slate-500 text-xs">
                Tidak ada data peserta didik yang cocok dengan kriteria filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase font-black tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-4 w-12 text-center">No</th>
                      <th className="py-3 px-4">Nama Peserta Didik</th>
                      <th className="py-3 px-4">NIS / NISN</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">L/P</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {siswaList.map((siswa: any, idx: number) => {
                      const statusUpper = (siswa.status || 'AKTIF').toUpperCase();
                      const isPindahStatus = ['PINDAH', 'MUTASI', 'MUTASI_KELUAR'].includes(statusUpper);
                      const isKeluarStatus = ['KELUAR', 'DO', 'DROP_OUT', 'MENGUNDURKAN_DIRI', 'MENINGGAL'].includes(statusUpper);
                      const isLulusStatus = ['LULUS', 'ALUMNI'].includes(statusUpper);
                      const isTidakAktifStatus = statusUpper === 'TIDAK_AKTIF' || statusUpper === 'NONAKTIF';
                      const isSudahMutasiResmi = isPindahStatus || isKeluarStatus;
                      const canReactivate = isSudahMutasiResmi || isTidakAktifStatus;
                      const siswaCatatan =
                        [siswa.alasan_keluar, siswa.catatan, siswa.alasan_pindah]
                          .map((v: any) => (v ? String(v).trim() : ''))
                          .filter(Boolean)
                          .filter((v: string, i: number, arr: string[]) => arr.indexOf(v) === i)
                          .join(' • ') || '';

                      const statusBadgeClass = isPindahStatus
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : isKeluarStatus
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        : isLulusStatus
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                        : isTidakAktifStatus
                        ? 'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';

                      return (
                        <tr key={siswa.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3 px-4 text-center font-mono text-slate-400">
                            {(page - 1) * limit + idx + 1}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {siswa.nama_siswa}
                            </div>
                            {siswaCatatan && (
                              <div
                                className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 truncate max-w-[280px]"
                                title={`Catatan: ${siswaCatatan}`}
                              >
                                Catatan: {siswaCatatan}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                            {siswa.nis} / {siswa.nisn || '-'}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                            {siswa.Kelas?.nama_kelas || siswa.kelas?.nama_kelas || '-'}
                          </td>
                          <td className="py-3 px-4 text-slate-500">
                            {siswa.jenis_kelamin || siswa.gender || '-'}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${statusBadgeClass}`}>
                              {siswa.status || 'AKTIF'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {!readOnly && (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {canReactivate && (
                                  <button
                                    type="button"
                                    disabled={reactivatingId === siswa.id}
                                    onClick={() => handleReactivateSiswa(siswa)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 transition-all cursor-pointer disabled:opacity-50"
                                    title="Batalkan status non-aktif/mutasi & aktifkan kembali menjadi AKTIF"
                                  >
                                    <RotateCcw size={13} />
                                    {reactivatingId === siswa.id ? 'Memproses...' : 'Aktifkan Kembali'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setKeluarSiswaId(siswa.id)}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                    isSudahMutasiResmi
                                      ? 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                                      : 'bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50'
                                  }`}
                                >
                                  <LogOut size={13} />
                                  {isSudahMutasiResmi
                                    ? 'Cetak Ulang Surat'
                                    : isTidakAktifStatus
                                    ? 'Eksekusi Mutasi'
                                    : 'Proses Mutasi Keluar'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {siswaPagination && siswaPagination.total > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs text-slate-500">
                    Halaman <strong className="text-slate-700 dark:text-slate-300">{page}</strong> dari{' '}
                    <strong className="text-slate-700 dark:text-slate-300">{siswaPagination.totalPages}</strong> ({siswaPagination.total} total data)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-500">Baris:</span>
                    <select
                      value={limit}
                      onChange={(e) => {
                        setLimit(Number(e.target.value));
                        setPage(1);
                      }}
                      className="text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      {[15, 25, 50, 100].map((opt) => (
                        <option key={opt} value={opt}>{opt} / hal</option>
                      ))}
                    </select>
                  </div>
                </div>
                {siswaPagination.totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(siswaPagination.totalPages, p + 1))}
                      disabled={page >= siswaPagination.totalPages}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* ─── TAB 2: MUTASI MASUK ─────────────────────────────────────────── */}
      {activeTab === 'masuk' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-transparent p-5 rounded-2xl border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-emerald-950 dark:text-emerald-200">
                Layanan Penerimaan Peserta Didik Baru Pindahan
              </h3>
              <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-1">
                Terbitkan surat keterangan kesediaan menerima siswa pindahan lengkap dengan nomor dinas baku dan ruang stempel basah.
              </p>
            </div>
            {!readOnly && (
              <button
                onClick={() => setIsMasukModalOpen(true)}
                className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 transition-all"
              >
                <Plus size={16} />
                Terbitkan Surat Siswa Masuk
              </button>
            )}
          </div>

          {/* Daftar Siswa Mutasi Masuk Terdaftar */}
          <SectionCard fullWidth noPadding className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Riwayat Siswa Mutasi Masuk yang Telah Diterbitkan Surat
              </h4>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                Total: {registerRekap.total_masuk} Siswa
              </span>
            </div>

            {isRegisterLoading ? (
              <div className="py-16 flex justify-center">
                <Loader size="md" />
              </div>
            ) : registerEntries.filter((e) => e.tipe === 'MUTASI_MASUK').length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Belum ada surat penerimaan siswa masuk yang diterbitkan.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase font-black tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-4 w-12 text-center">No</th>
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-4">Sekolah Asal</th>
                      <th className="py-3 px-4">Kelas Tujuan</th>
                      <th className="py-3 px-4">No. Surat Diterima</th>
                      <th className="py-3 px-4">Tanggal Masuk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {registerEntries
                      .filter((e) => e.tipe === 'MUTASI_MASUK')
                      .map((entry, idx) => (
                        <tr key={entry.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                            {entry.nama_siswa}
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                            {entry.sekolah_asal || '-'}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                            {entry.kelas}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {entry.nomor_surat}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {new Date(entry.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* ─── TAB 3: BUKU REGISTER MUTASI AKREDITASI ──────────────────────── */}
      {activeTab === 'register' && (
        <div className="space-y-4">
          {/* Stat Cards Akreditasi */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Mutasi Masuk</p>
                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {registerRekap.total_masuk}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600">
                <LogIn size={20} />
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Mutasi Keluar</p>
                <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">
                  {registerRekap.total_keluar}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600">
                <LogOut size={20} />
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Seluruh Mutasi</p>
                <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                  {registerRekap.total_mutasi}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600">
                <BookOpen size={20} />
              </div>
            </div>
          </div>

          {/* Filter Bar Tipe Register */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['ALL', 'MASUK', 'KELUAR'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setRegisterFilterTipe(t)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    registerFilterTipe === t
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {t === 'ALL' ? 'Semua Jenis' : t === 'MASUK' ? 'Mutasi Masuk Saja' : 'Mutasi Keluar Saja'}
                </button>
              ))}
            </div>

            <button
              onClick={() => setIsRegisterPrintOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            >
              <Printer size={14} />
              Cetak Register A4 Landscape
            </button>
          </div>

          {/* Tabel Buku Register Mutasi */}
          <SectionCard fullWidth noPadding className="overflow-hidden">
            {isRegisterLoading ? (
              <div className="py-20 flex justify-center">
                <Loader size="lg" />
              </div>
            ) : registerEntries.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Belum ada entri buku register mutasi pada kriteria ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase font-black tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-4 w-12 text-center">No</th>
                      <th className="py-3 px-4">Tanggal</th>
                      <th className="py-3 px-4">Jenis</th>
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-4">NIS / NISN</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Sekolah Asal / Tujuan</th>
                      <th className="py-3 px-4">No. Surat Dinas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {registerEntries.map((entry, idx) => {
                      const isKeluar = entry.tipe === 'MUTASI_KELUAR';
                      return (
                        <tr key={entry.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                            {new Date(entry.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                isKeluar
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              }`}
                            >
                              {isKeluar ? 'KELUAR' : 'MASUK'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                            {entry.nama_siswa}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                            {entry.nis} / {entry.nisn || '-'}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                            {entry.kelas}
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                            {isKeluar ? (
                              <div>
                                <span className="font-semibold text-rose-700 dark:text-rose-400">Ke: {entry.sekolah_tujuan}</span>
                                <p className="text-[10px] text-slate-400 mt-0.5">Alasan: {entry.alasan}</p>
                              </div>
                            ) : (
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">Dari: {entry.sekolah_asal}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {entry.nomor_surat}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* ─── TAB 4: ARSIP SURAT MUTASI (AGENDA) ───────────────────────────── */}
      {activeTab === 'agenda' && (
        <div className="space-y-4">
          {/* Search Bar */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={agendaSearch}
                onChange={(e) => {
                  setAgendaSearch(e.target.value);
                  setAgendaPage(1);
                }}
                placeholder="Cari nomor surat, perihal, nama sekolah tujuan/asal..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <SectionCard fullWidth noPadding className="overflow-hidden">
            {isAgendaLoading ? (
              <div className="py-20 flex justify-center">
                <Loader size="lg" />
              </div>
            ) : agendaList.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Belum ada arsip surat mutasi yang tersimpan di agenda keluar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase font-black tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-4 w-12 text-center">No</th>
                      <th className="py-3 px-4">Nomor Surat</th>
                      <th className="py-3 px-4">Perihal / Judul</th>
                      <th className="py-3 px-4">Tujuan / Asal Sekolah</th>
                      <th className="py-3 px-4">Siswa Terkait</th>
                      <th className="py-3 px-4">Tgl Terbit</th>
                      <th className="py-3 px-4">Penerbit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {agendaList.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 text-center font-mono text-slate-400">
                          {(agendaPage - 1) * 15 + idx + 1}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-800 dark:text-slate-200">
                          {item.nomor_surat}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {item.judul}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {item.tujuan_surat || '-'}
                        </td>
                        <td className="py-3 px-4 font-semibold text-indigo-600 dark:text-indigo-400">
                          {item.siswa?.nama_siswa || item.metadata?.nama_siswa || '-'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {new Date(item.tanggal_surat).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{item.created_by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Agenda */}
            {agendaPagination && agendaPagination.totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs text-slate-500">
                  Halaman {agendaPage} dari {agendaPagination.totalPages} ({agendaPagination.total} arsip)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setAgendaPage((p) => Math.max(1, p - 1))}
                    disabled={agendaPage <= 1}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    onClick={() => setAgendaPage((p) => Math.min(agendaPagination.totalPages, p + 1))}
                    disabled={agendaPage >= agendaPagination.totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* ─── MODALS ──────────────────────────────────────────────────────── */}
      {keluarSiswaId && (
        <MutasiKeluarModal
          isOpen={Boolean(keluarSiswaId)}
          onClose={() => setKeluarSiswaId(null)}
          siswaId={keluarSiswaId}
          onSuccess={() => {
            refetchSiswa();
            refetchRegister();
          }}
        />
      )}

      {isMasukModalOpen && (
        <MutasiMasukModal
          isOpen={isMasukModalOpen}
          onClose={() => setIsMasukModalOpen(false)}
          onSuccess={() => {
            refetchRegister();
          }}
        />
      )}

      {isRegisterPrintOpen && (
        <BukuRegisterPrintModal
          isOpen={isRegisterPrintOpen}
          onClose={() => setIsRegisterPrintOpen(false)}
          tahunPelajaranId={effectiveTpId}
          tahunPelajaran={filter.activeTpYear?.tahun}
          tipe={registerFilterTipe}
        />
      )}
    </div>
  );
});

MutasiSiswaView.displayName = 'MutasiSiswaView';
