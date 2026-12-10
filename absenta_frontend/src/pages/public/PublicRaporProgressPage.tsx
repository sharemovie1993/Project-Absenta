import React, { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  AlertTriangle,
  Search,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  LogIn,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { fetchPublicRaporProgress } from '@/api/rapor.api';
import { getShortSubjectName } from '@/utils/mapelAbbreviator';

type StatusFilter = 'all' | 'completed' | 'needs_remedial' | 'partial' | 'empty';

export const PublicRaporProgressPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['public-rapor-progress', token],
    queryFn: () => fetchPublicRaporProgress(token),
    enabled: Boolean(token),
    retry: false,
    staleTime: 60 * 1000,
  });

  const teachers = data?.teachers || [];
  const meta = data?.meta || {};

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((g: any) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (!q) return true;
      const matchName = String(g.nama_guru || '').toLowerCase().includes(q);
      const matchMapel = (g.tasks || []).some((t: any) =>
        String(t.nama_mapel || '').toLowerCase().includes(q) ||
        String(t.nama_kelas || '').toLowerCase().includes(q)
      );
      return matchName || matchMapel;
    });
  }, [teachers, statusFilter, search]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-500">
        <div className="w-10 h-10 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin mb-3" />
        <p className="text-sm font-semibold">Memuat Papan Pantau Progres Nilai Rapor...</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 p-7 text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-black text-slate-900">Tautan Tidak Tersedia</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              {(error as Error)?.message || 'Tautan papan pantau sudah kadaluarsa atau dicabut oleh Tim Kurikulum.'}
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition"
          >
            <LogIn size={14} />
            <span>Masuk ke Absenta</span>
          </Link>
        </div>
      </div>
    );
  }

  const periodText = [meta.tahun_pelajaran?.tahun, meta.semester?.nama_semester].filter(Boolean).join(' • ');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      {/* Header Banner */}
      <header className="bg-gradient-to-r from-indigo-700 via-indigo-600 to-emerald-600 text-white">
        <div className="max-w-4xl mx-auto px-4 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider">
              <ShieldCheck size={12} />
              <span>Papan Pantau Resmi Kurikulum (Read-Only)</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight">
              Progres Input Nilai Rapor — {data.school.name}
            </h1>
            <p className="text-xs text-indigo-100">
              {periodText || 'Periode Aktif'} • Penyelesaian Sekolah:{' '}
              <strong className="text-white">{meta.percentage || 0}%</strong> ({meta.completed_tasks || 0}/
              {meta.total_tasks || 0} rombel tuntas)
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition cursor-pointer"
            >
              <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} />
              <span>Perbarui</span>
            </button>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-black shadow-sm transition"
            >
              <LogIn size={13} />
              <span>Input Nilai</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-4">
        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-emerald-700 text-[11px] font-bold">
              <span>Tuntas 100%</span>
              <CheckCircle2 size={15} />
            </div>
            <p className="mt-1 text-2xl font-black text-emerald-700">{meta.guru_completed || 0}</p>
            <p className="text-[10px] text-slate-400">Guru selesai tanpa remedial</p>
          </div>

          <div className="bg-white rounded-2xl border border-orange-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-orange-700 text-[11px] font-bold">
              <span>Perlu Remedial</span>
              <AlertTriangle size={15} />
            </div>
            <p className="mt-1 text-2xl font-black text-orange-700">{meta.guru_remedial || 0}</p>
            <p className="text-[10px] text-slate-400">Lengkap, ada nilai &lt; KKM</p>
          </div>

          <div className="bg-white rounded-2xl border border-amber-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-amber-700 text-[11px] font-bold">
              <span>Dalam Proses</span>
              <Clock size={15} />
            </div>
            <p className="mt-1 text-2xl font-black text-amber-700">{meta.guru_partial || 0}</p>
            <p className="text-[10px] text-slate-400">Sebagian rombel/komponen</p>
          </div>

          <div className="bg-white rounded-2xl border border-rose-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-rose-700 text-[11px] font-bold">
              <span>Belum Input</span>
              <AlertCircle size={15} />
            </div>
            <p className="mt-1 text-2xl font-black text-rose-700">{meta.guru_empty || 0}</p>
            <p className="text-[10px] text-slate-400">Belum ada nilai masuk</p>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama guru, mata pelajaran, atau kelas..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'all', label: `Semua (${teachers.length})` },
                { id: 'completed', label: `Tuntas 100% (${meta.guru_completed || 0})` },
                { id: 'needs_remedial', label: `Perlu Remedial (${meta.guru_remedial || 0})` },
                { id: 'partial', label: `Dalam Proses (${meta.guru_partial || 0})` },
                { id: 'empty', label: `Belum Input (${meta.guru_empty || 0})` },
              ] as Array<{ id: StatusFilter; label: string }>
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  statusFilter === pill.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {/* List Guru */}
        <div className="space-y-2.5">
          {filteredTeachers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              Tidak ada guru yang sesuai filter saat ini.
            </div>
          ) : (
            filteredTeachers.map((guru: any) => {
              const isExpanded = expandedIds.has(guru.guru_id);
              const uniqueMapels = Array.from(new Set((guru.tasks || []).map((t: any) => t.nama_mapel))) as string[];
              return (
                <div
                  key={guru.guru_id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs space-y-2.5"
                >
                  <div
                    onClick={() => toggleExpand(guru.guru_id)}
                    className="flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 font-black text-xs flex items-center justify-center shrink-0">
                        {String(guru.nama_guru || '?').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{guru.nama_guru}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {uniqueMapels.map((m) => getShortSubjectName(m)).join(', ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          guru.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : guru.status === 'needs_remedial'
                            ? 'bg-orange-50 text-orange-700'
                            : guru.status === 'partial'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {guru.status === 'completed'
                          ? 'Tuntas'
                          : guru.status === 'needs_remedial'
                          ? `Remedial (${guru.total_siswa_remedial || 0})`
                          : guru.status === 'partial'
                          ? 'Proses'
                          : 'Belum'}
                      </span>
                      <span className="text-slate-400">
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                      <span>
                        {guru.tuntas_tugas}/{guru.total_tugas} Rombel Tuntas
                      </span>
                      <span>{guru.percentage}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          guru.status === 'completed'
                            ? 'bg-emerald-500'
                            : guru.status === 'needs_remedial'
                            ? 'bg-orange-500'
                            : guru.percentage > 0
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${guru.percentage}%` }}
                      />
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {(guru.tasks || []).map((t: any, idx: number) => (
                        <div
                          key={idx}
                          className={`p-2 rounded-xl border text-[10.5px] ${
                            t.status === 'completed'
                              ? 'bg-emerald-50/70 border-emerald-200'
                              : t.status === 'needs_remedial'
                              ? 'bg-orange-50/70 border-orange-200'
                              : t.status === 'partial'
                              ? 'bg-amber-50/70 border-amber-200'
                              : 'bg-rose-50/70 border-rose-200'
                          }`}
                        >
                          <div className="flex items-center justify-between font-bold text-slate-800">
                            <span className="truncate">{t.nama_kelas}</span>
                            <span className="font-mono text-[9.5px]">
                              {t.siswa_terisi}/{t.total_siswa}
                            </span>
                          </div>
                          <p className="text-[9.5px] text-slate-500 truncate mt-0.5">
                            {getShortSubjectName(t.nama_mapel)}
                            {t.status === 'needs_remedial' && t.siswa_remedial
                              ? ` • ${t.siswa_remedial} remedial`
                              : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <footer className="pt-4 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <BookOpen size={12} />
          <span>Data sinkron real-time dengan Kurikulum &amp; Dashboard Guru • Absenta</span>
        </footer>
      </main>
    </div>
  );
};

export default PublicRaporProgressPage;
