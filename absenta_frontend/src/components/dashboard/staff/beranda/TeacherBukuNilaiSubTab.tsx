import React, { useState, useMemo, useDeferredValue, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  GraduationCap, 
  Users, 
  ArrowRight, 
  Search,
  Calendar,
  X,
  Sparkles,
  Check,
  CheckCircle2,
  Clock,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  BookOpen
} from 'lucide-react';
import { raporApi } from '@/api/rapor.api';
import { HubCard, HubBentoGrid, type HubBentoCell } from '@/components/ui/hub';
import { Modal } from '@/components/ui/Modal';
import { InputNilaiView } from '@/components/rapor/input-nilai/InputNilaiView';
import { useAcademicFilter } from '@/components/common/academic-filter';
import { safeArr } from '@/components/kurikulum/dashboard/DashboardComponents';

export interface TeacherKbmTask {
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  jurusan_id?: string | null;
  kode_jurusan?: string | null;
  nama_jurusan?: string | null;
  program_keahlian_nama?: string | null;
  unit_jurusan_id?: string | null;
  unit_kode_jurusan?: string | null;
  unit_nama_jurusan?: string | null;
  total_siswa: number;
  siswa_terisi?: number;
  siswa_remedial?: number;
  kkm?: number;
  status: 'completed' | 'needs_remedial' | 'partial' | 'empty';
  kurikulum?: string;
}

interface TeacherBukuNilaiSubTabProps {
  guruId?: string;
  guruNama?: string;
  className?: string;
}

export const TeacherBukuNilaiSubTab: React.FC<TeacherBukuNilaiSubTabProps> = React.memo(({
  guruId,
  className,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'needs_remedial' | 'partial' | 'empty'>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [selectedRombel, setSelectedRombel] = useState<{
    kelasId: string;
    mapelId: string;
    namaKelas: string;
    namaMapel: string;
    jurusanId?: string | null;
    kodeJurusan?: string | null;
    namaJurusan?: string | null;
  } | null>(null);

  // Ambil konteks Tahun Pelajaran & Semester aktif untuk penanda periode
  const { activeYear, activeSemester } = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const { data: progressRes, isLoading } = useQuery({
    queryKey: ['rapor-teacher-progress-subtab', guruId],
    queryFn: () => raporApi.getTeacherProgress().catch(() => ({ success: true, data: null })),
    staleTime: 60 * 1000,
  });

  const progressData = progressRes?.data || progressRes || {};
  const tasks: TeacherKbmTask[] = safeArr(progressData?.tasks);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const remedialTasks = tasks.filter((t) => t.status === 'needs_remedial').length;
  const partialTasks = tasks.filter((t) => t.status === 'partial').length;
  const emptyTasks = tasks.filter((t) => !t.status || t.status === 'empty').length;

  // Reset page ke 1 setiap kali filter berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, deferredSearch]);

  // Filter gabungan berdasarkan Status KPI dan Pencarian Teks Terisolasi
  const filteredTasks = useMemo(() => {
    let result = tasks;
    if (statusFilter !== 'all') {
      result = result.filter((t) => {
        if (statusFilter === 'completed') return t.status === 'completed';
        if (statusFilter === 'needs_remedial') return t.status === 'needs_remedial';
        if (statusFilter === 'partial') return t.status === 'partial';
        if (statusFilter === 'empty') return !t.status || t.status === 'empty';
        return true;
      });
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter((t) =>
        t.nama_kelas?.toLowerCase().includes(q) ||
        t.nama_mapel?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [tasks, statusFilter, deferredSearch]);

  // Paginasi High Density
  const totalPages = Math.ceil(filteredTasks.length / pageSize) || 1;
  const paginatedTasks = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTasks.slice(start, start + pageSize);
  }, [filteredTasks, currentPage, pageSize]);

  const handleOpenInputNilaiModal = (t: TeacherKbmTask) => {
    setSelectedRombel({
      kelasId: t.kelas_id,
      mapelId: t.mapel_id,
      namaKelas: t.nama_kelas,
      namaMapel: t.nama_mapel,
      jurusanId: t.jurusan_id || t.unit_jurusan_id || null,
      kodeJurusan: t.kode_jurusan || t.unit_kode_jurusan || null,
      namaJurusan: t.nama_jurusan || t.unit_nama_jurusan || null,
    });
  };

  const handleCloseModal = () => {
    setSelectedRombel(null);
    queryClient.invalidateQueries({ queryKey: ['rapor-teacher-progress-subtab'] });
  };

  // ─── Bento Grid 4 Sel Garis Rambut (Standar Shopee-Grade UI) ───
  const bentoCells: HubBentoCell[] = useMemo(() => [
    {
      id: 'all',
      title: 'Total Rombel',
      value: `${totalTasks} Rombel`,
      icon: BookOpen,
      iconColorClass: statusFilter === 'all'
        ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 ring-1 ring-indigo-500/40'
        : 'text-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40',
      badge: statusFilter === 'all' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'all',
      onClick: () => setStatusFilter('all'),
    },
    {
      id: 'completed',
      title: 'Nilai Tuntas',
      value: `${completedTasks} Tuntas`,
      icon: CheckCircle2,
      iconColorClass: statusFilter === 'completed'
        ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-500/40'
        : 'text-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40',
      badge: statusFilter === 'completed' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'completed',
      onClick: () => setStatusFilter((prev) => (prev === 'completed' ? 'all' : 'completed')),
    },
    ...(remedialTasks > 0
      ? [
          {
            id: 'needs_remedial',
            title: 'Perlu Remedial',
            value: `${remedialTasks} Rombel`,
            icon: AlertCircle,
            iconColorClass:
              statusFilter === 'needs_remedial'
                ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 ring-1 ring-rose-500/40'
                : 'text-rose-600 bg-rose-50/70 dark:bg-rose-950/40',
            badge:
              statusFilter === 'needs_remedial' ? (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300">
                  <Check size={9} /> Aktif
                </span>
              ) : undefined,
            isActive: statusFilter === 'needs_remedial',
            onClick: () => setStatusFilter((prev) => (prev === 'needs_remedial' ? 'all' : 'needs_remedial')),
          },
        ]
      : []),
    {
      id: 'partial',
      title: 'Sebagian Terisi',
      value: `${partialTasks} Berjalan`,
      icon: Clock,
      iconColorClass: statusFilter === 'partial'
        ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 ring-1 ring-amber-500/40'
        : 'text-amber-600 bg-amber-50/70 dark:bg-amber-950/40',
      badge: statusFilter === 'partial' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'partial',
      onClick: () => setStatusFilter((prev) => (prev === 'partial' ? 'all' : 'partial')),
    },
    {
      id: 'empty',
      title: 'Belum Diisi',
      value: `${emptyTasks} Kosong`,
      icon: AlertCircle,
      iconColorClass: statusFilter === 'empty'
        ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 ring-1 ring-rose-500/40'
        : 'text-rose-600 bg-rose-50/70 dark:bg-rose-950/40',
      badge: statusFilter === 'empty' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'empty',
      onClick: () => setStatusFilter((prev) => (prev === 'empty' ? 'all' : 'empty')),
    },
  ], [totalTasks, completedTasks, partialTasks, emptyTasks, statusFilter]);

  return (
    <div className={`space-y-4 ${className || ''}`}>
      {/* ─── Bento Grid 4 Sel Garis Rambut (Standar Shopee UI) ─── */}
      <HubCard noPadding>
        <HubBentoGrid cells={bentoCells} columns={4} />
      </HubCard>

      {/* ─── Kontainer Daftar Kelas & Input Nilai ─── */}
      <HubCard
        title={
          <div className="flex items-center gap-2 flex-wrap">
            <span>Daftar Rombel &amp; Mata Pelajaran</span>
            {(activeSemester?.nama || activeYear?.nama) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/80 text-[10px] font-bold">
                <Calendar size={11} />
                <span>{activeSemester?.nama || 'Semester'} {activeYear?.nama || ''}</span>
              </span>
            )}
          </div>
        }
        badge={
          statusFilter !== 'all'
            ? `${filteredTasks.length} dari ${tasks.length} Rombel`
            : `${tasks.length} Rombel`
        }
        badgeVariant={statusFilter !== 'all' ? 'purple' : 'default'}
        action={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Reset Button saat filter status aktif */}
            {statusFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-lg font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                title="Tampilkan Seluruh Rombel"
              >
                <span>Reset Filter</span>
                <X size={13} />
              </button>
            )}

            {/* Input Pencarian */}
            <div className="relative w-44 sm:w-60">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kelas / mapel..."
                className="w-full pl-8 pr-7 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        }
      >
        {isLoading ? (
          <div className="py-12 flex justify-center items-center text-slate-400 text-xs">
            Memuat data rombel mengajar...
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs space-y-1">
            <p className="font-semibold text-slate-600 dark:text-slate-300">
              Tidak ada rombel yang sesuai kriteria pencarian / filter.
            </p>
            {statusFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="text-purple-600 dark:text-purple-400 font-bold hover:underline inline-block mt-1"
              >
                Tampilkan semua {tasks.length} rombel diampu
              </button>
            )}
          </div>
        ) : (
          <div>
            {/* ─── Mode Mobile: Shopee-Grade Flat List Cards (< sm) ─── */}
            <div className="block sm:hidden space-y-2.5">
              {paginatedTasks.map((t, idx) => {
                const isCompleted = t.status === 'completed';
                const isPartial = t.status === 'partial';
                const totalSiswa = Number(t.total_siswa) || 0;
                const siswaTerisi = t.siswa_terisi !== undefined 
                  ? Number(t.siswa_terisi) 
                  : (isCompleted ? totalSiswa : 0);
                const percentage = totalSiswa > 0 
                  ? Math.min(100, Math.round((siswaTerisi / totalSiswa) * 100)) 
                  : (isCompleted ? 100 : 0);
                const rowNumber = (currentPage - 1) * pageSize + idx + 1;

                return (
                  <div
                    key={`mobile-${t.kelas_id}_${t.mapel_id}_${idx}`}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs space-y-2.5"
                  >
                    {/* Header: Kelas & Status Badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 font-bold text-[10px] border border-purple-200/60 dark:border-purple-800/60 shrink-0">
                          {t.nama_kelas}
                        </span>
                        {(t.kode_jurusan || t.unit_kode_jurusan) && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-[9px] shrink-0">
                            {t.kode_jurusan || t.unit_kode_jurusan}
                          </span>
                        )}
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {t.nama_mapel}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                          isCompleted
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                            : isPartial
                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                            : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isCompleted
                              ? 'bg-emerald-500'
                              : isPartial
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-rose-500'
                          }`}
                        />
                        <span>{isCompleted ? 'Tuntas' : isPartial ? 'Sebagian' : 'Belum'}</span>
                      </span>
                    </div>

                    {/* Progres Nilai */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400 font-medium">
                          {rowNumber}. {totalSiswa} Siswa Terdaftar
                        </span>
                        <span
                          className={`font-bold ${
                            isCompleted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isPartial
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {siswaTerisi}/{totalSiswa} ({percentage}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isCompleted
                              ? 'bg-emerald-500'
                              : isPartial
                              ? 'bg-amber-500'
                              : 'bg-rose-400'
                          }`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>

                    {/* Tombol Aksi Mobile */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">Kurikulum Merdeka</span>
                      <button
                        type="button"
                        onClick={() => handleOpenInputNilaiModal(t)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs bg-purple-600 hover:bg-purple-700 text-white"
                      >
                        <span>Input Nilai</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ─── Mode Desktop: Tabular Data Table (>= sm) ─── */}
            <div className="hidden sm:block overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-3.5 w-12 text-center">No</th>
                    <th className="py-3 px-3.5 w-32">Kelas</th>
                    <th className="py-3 px-3.5">Mata Pelajaran</th>
                    <th className="py-3 px-3.5 text-center w-32">Siswa Terdaftar</th>
                    <th className="py-3 px-3.5 w-48">Progres Pengisian</th>
                    <th className="py-3 px-3.5 w-36">Status</th>
                    <th className="py-3 px-3.5 text-right w-28">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {paginatedTasks.map((t, idx) => {
                    const isCompleted = t.status === 'completed';
                    const isNeedsRemedial = t.status === 'needs_remedial';
                    const isPartial = t.status === 'partial';
                    const totalSiswa = Number(t.total_siswa) || 0;
                    const siswaTerisi = t.siswa_terisi !== undefined 
                      ? Number(t.siswa_terisi) 
                      : (isCompleted || isNeedsRemedial ? totalSiswa : 0);
                    const siswaRemedial = Number(t.siswa_remedial) || 0;
                    const percentage = totalSiswa > 0 
                      ? Math.min(100, Math.round((siswaTerisi / totalSiswa) * 100)) 
                      : (isCompleted || isNeedsRemedial ? 100 : 0);
                    const rowNumber = (currentPage - 1) * pageSize + idx + 1;

                    return (
                      <tr
                        key={`desktop-${t.kelas_id}_${t.mapel_id}_${idx}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors group"
                      >
                        <td className="py-3 px-3.5 text-center text-slate-400 font-semibold">
                          {rowNumber}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2.5 py-1 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 font-bold text-[11px] border border-purple-200/60 dark:border-purple-800/60">
                              {t.nama_kelas}
                            </span>
                            {(t.kode_jurusan || t.unit_kode_jurusan) && (
                              <span
                                title={t.nama_jurusan || t.unit_nama_jurusan || undefined}
                                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-[10px]"
                              >
                                {t.kode_jurusan || t.unit_kode_jurusan}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-bold text-slate-900 dark:text-white text-xs">
                            {t.nama_mapel}
                          </div>
                          <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                            Kurikulum Merdeka
                          </div>
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                            <Users size={12} className="text-slate-400" />
                            <span>{totalSiswa} Siswa</span>
                          </span>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-semibold">
                              <span
                                className={
                                  isCompleted
                                    ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                                    : isNeedsRemedial
                                    ? 'text-rose-600 dark:text-rose-400 font-bold'
                                    : isPartial
                                    ? 'text-amber-600 dark:text-amber-400 font-bold'
                                    : 'text-slate-400'
                                }
                              >
                                {siswaTerisi}/{totalSiswa} Siswa
                              </span>
                              <span className="text-slate-400 font-bold">{percentage}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  isCompleted
                                    ? 'bg-emerald-500'
                                    : isNeedsRemedial
                                    ? 'bg-rose-500'
                                    : isPartial
                                    ? 'bg-amber-500'
                                    : 'bg-rose-400'
                                }`}
                                style={{ width: `${percentage}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                              isCompleted
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                                : isNeedsRemedial
                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                : isPartial
                                ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                            }`}
                            title={
                              isNeedsRemedial
                                ? `Terdapat ${siswaRemedial} siswa dengan komponen nilai di bawah KKM (${t.kkm ?? 70})`
                                : undefined
                            }
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isCompleted
                                  ? 'bg-emerald-500'
                                  : isNeedsRemedial
                                  ? 'bg-rose-500 animate-pulse'
                                  : isPartial
                                  ? 'bg-amber-500 animate-pulse'
                                  : 'bg-rose-500'
                              }`}
                            />
                            <span>
                              {isCompleted
                                ? 'Nilai Tuntas'
                                : isNeedsRemedial
                                ? `Perlu Remedial (${siswaRemedial} Merah)`
                                : isPartial
                                ? (t as any).missing_sumatif_harian > 0
                                  ? `Sumatif Harian Kosong${siswaRemedial > 0 ? ` (${siswaRemedial} Merah)` : ''}`
                                  : siswaRemedial > 0
                                  ? `Sebagian Terisi (${siswaRemedial} Merah)`
                                  : 'Sebagian Terisi'
                                : 'Belum Diisi'}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenInputNilaiModal(t)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs bg-purple-600 hover:bg-purple-700 text-white"
                          >
                            <span>Input Nilai</span>
                            <ArrowRight size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* ─── Paginasi High-Density Buku Nilai ─── */}
            {filteredTasks.length > pageSize && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                  <span>
                    Menampilkan <span className="font-bold text-slate-800 dark:text-slate-200">{(currentPage - 1) * pageSize + 1}</span> - <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min(currentPage * pageSize, filteredTasks.length)}</span> dari <span className="font-bold text-slate-800 dark:text-slate-200">{filteredTasks.length}</span> rombel
                  </span>
                  <span className="hidden sm:inline">&bull;</span>
                  <div className="hidden sm:flex items-center gap-1">
                    <span>Per hal:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 focus:outline-none"
                    >
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-all shadow-2xs"
                    title="Halaman Sebelumnya"
                    aria-label="Halaman Sebelumnya"
                  >
                    <ChevronLeft size={14} />
                  </button>

                  <div className="flex items-center gap-1 px-1">
                    <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800">
                      {currentPage} / {totalPages}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-all shadow-2xs"
                    title="Halaman Selanjutnya"
                    aria-label="Halaman Selanjutnya"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </HubCard>

      {/* ─── Modal Fullscreen Lembar Input Nilai e-Rapor ─── */}
      {selectedRombel && (
        <Modal
          isOpen={!!selectedRombel}
          onClose={handleCloseModal}
          closeOnBackdropClick={false}
          closeOnEscape={false}
          size="full"
          className="max-w-[98vw] w-[98vw] h-[95vh] max-h-[95vh] my-auto"
          contentClassName="p-2 sm:p-5 overflow-y-auto"
          title={
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <GraduationCap size={18} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                  Lembar Input Nilai e-Rapor
                </h3>
                <p className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {selectedRombel.namaKelas}
                  {(selectedRombel.kodeJurusan || selectedRombel.namaJurusan)
                    ? ` (${selectedRombel.kodeJurusan || selectedRombel.namaJurusan})`
                    : ''}
                  {' '}&bull; {selectedRombel.namaMapel}
                </p>
              </div>
            </div>
          }
        >
          <InputNilaiView
            initialKelasId={selectedRombel.kelasId}
            initialMapelId={selectedRombel.mapelId}
            initialJurusanId={selectedRombel.jurusanId || undefined}
            initialKodeJurusan={selectedRombel.kodeJurusan || undefined}
            initialJurusanNama={selectedRombel.namaJurusan || undefined}
            isModal={true}
            hideLayout={true}
            onClose={handleCloseModal}
          />
        </Modal>
      )}
    </div>
  );
});

TeacherBukuNilaiSubTab.displayName = 'TeacherBukuNilaiSubTab';
