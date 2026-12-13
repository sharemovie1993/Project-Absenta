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
  Users,
  Trophy,
  Lock,
  Printer,
} from 'lucide-react';
import { fetchPublicRaporProgress } from '@/api/rapor.api';
import { getShortSubjectName } from '@/utils/mapelAbbreviator';
import { PersonPhoto } from '@/components/ui/PersonPhoto';

type StatusFilter = 'all' | 'completed' | 'needs_remedial' | 'partial' | 'empty';
type PublicMainTab = 'WALI_KELAS' | 'GURU_MAPEL' | 'ESKUL';

export const PublicRaporProgressPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [activeTab, setActiveTab] = useState<PublicMainTab>('WALI_KELAS');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [waliFilter, setWaliFilter] = useState<'ALL' | 'CLEAR' | 'PENDING'>('ALL');
  const [eskulFilter, setEskulFilter] = useState<'ALL' | 'LOCKED' | 'COMPLETED' | 'PENDING'>('ALL');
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
  const classReadiness = data?.class_readiness || null;
  const eskulProgress = data?.eskul_progress || null;

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = classReadiness?.classes || [];
    return list.filter((c: any) => {
      if (waliFilter === 'CLEAR' && !c.is_ready_to_print) return false;
      if (waliFilter === 'PENDING' && c.is_ready_to_print) return false;
      if (!q) return true;
      return (
        String(c.nama_kelas || '').toLowerCase().includes(q) ||
        String(c.jurusan_nama || '').toLowerCase().includes(q) ||
        String(c.wali_kelas_nama || '').toLowerCase().includes(q)
      );
    });
  }, [classReadiness, waliFilter, search]);

  const filteredEskuls = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = eskulProgress?.eskuls || [];
    return list.filter((e: any) => {
      if (eskulFilter === 'LOCKED' && !e.is_locked) return false;
      if (eskulFilter === 'COMPLETED' && !e.is_completed) return false;
      if (eskulFilter === 'PENDING' && e.is_completed) return false;
      if (!q) return true;
      return (
        String(e.nama_eskul || '').toLowerCase().includes(q) ||
        (e.pembina_names || []).some((n: string) => n.toLowerCase().includes(q))
      );
    });
  }, [eskulProgress, eskulFilter, search]);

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
              {periodText || 'Periode Aktif'} •{' '}
              {classReadiness?.meta ? (
                <>
                  Siap Cetak:{' '}
                  <strong className="text-white">
                    {classReadiness.meta.clear_count}/{classReadiness.meta.total_kelas} Kelas
                  </strong>{' '}
                  ({classReadiness.meta.percentage}%) •{' '}
                </>
              ) : null}
              Nilai Mapel: <strong className="text-white">{meta.percentage || 0}%</strong> ({meta.completed_tasks || 0}/
              {meta.total_tasks || 0} rombel tuntas)
            </p>
            {Number(meta.excluded_pkl_non_kbm_kelas_count || 0) > 0 && (
              <p className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/15 text-[11px] font-medium text-white/95">
                <span>
                  {meta.excluded_pkl_non_kbm_kelas_count} kelas dalam masa tangguh / Non-KBM
                  {Array.isArray(meta.excluded_period_names) && meta.excluded_period_names.length > 0
                    ? ` (${meta.excluded_period_names.join(', ')})`
                    : ''}{' '}
                  dikecualikan otomatis
                </span>
              </p>
            )}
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
        {/* Priority Tab Switcher: Wali Kelas (Default) | Guru Mapel | Eskul */}
        <div className="flex items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setActiveTab('WALI_KELAS');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition shrink-0 cursor-pointer ${
              activeTab === 'WALI_KELAS'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Printer size={14} />
            <span>Kesiapan Cetak Wali Kelas</span>
            {classReadiness?.meta && (
              <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${activeTab === 'WALI_KELAS' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>
                {classReadiness.meta.clear_count}/{classReadiness.meta.total_kelas}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('GURU_MAPEL');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition shrink-0 cursor-pointer ${
              activeTab === 'GURU_MAPEL'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users size={14} />
            <span>Progres Guru Mapel</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${activeTab === 'GURU_MAPEL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>
              {meta.guru_completed || 0}/{teachers.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('ESKUL');
              setSearch('');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition shrink-0 cursor-pointer ${
              activeTab === 'ESKUL'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Trophy size={14} />
            <span>Progres &amp; Kunci Eskul</span>
            {eskulProgress?.meta && (
              <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${activeTab === 'ESKUL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>
                {eskulProgress.meta.locked_count}/{eskulProgress.meta.total_eskul}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'WALI_KELAS' && (
          <>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama kelas, jurusan, atau wali kelas..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {([
                  { id: 'ALL', label: `Semua (${classReadiness?.classes?.length || 0})` },
                  { id: 'CLEAR', label: `Clear Siap Cetak (${classReadiness?.meta?.clear_count || 0})` },
                  { id: 'PENDING', label: `Belum Clear (${classReadiness?.meta?.pending_count || 0})` },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setWaliFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition shrink-0 cursor-pointer ${
                      waliFilter === f.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredClasses.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                  Tidak ada kelas yang sesuai dengan filter.
                </div>
              ) : (
                filteredClasses.map((cls: any) => {
                  const isExpanded = expandedIds.has(`cls-${cls.kelas_id}`);
                  return (
                    <div
                      key={cls.kelas_id}
                      className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => cls.pending_gates?.length > 0 && toggleExpand(`cls-${cls.kelas_id}`)}
                        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {cls.is_ready_to_print ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                          ) : (
                            <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-black text-slate-900">{cls.nama_kelas}</p>
                              {cls.jurusan_nama && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                                  {cls.jurusan_nama}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              Wali Kelas: {cls.wali_kelas_nama || 'Belum Ditetapkan'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-black border ${
                              cls.is_ready_to_print
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {cls.is_ready_to_print ? 'CLEAR • SIAP CETAK' : `${cls.gates_ok}/${cls.gates_total} Syarat`}
                          </span>
                          {cls.pending_gates?.length > 0 &&
                            (isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />)}
                        </div>
                      </button>

                      {isExpanded && cls.pending_gates?.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          {cls.pending_gates.map((g: any) => (
                            <div key={g.key} className="rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2 text-xs">
                              <div className="font-bold text-amber-800">
                                {g.label} {g.detail ? <span className="font-normal text-slate-600">({g.detail})</span> : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {activeTab === 'ESKUL' && (
          <>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama eskul atau pembina..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {([
                  { id: 'ALL', label: `Semua (${eskulProgress?.eskuls?.length || 0})` },
                  { id: 'LOCKED', label: `Terkunci (${eskulProgress?.meta?.locked_count || 0})` },
                  { id: 'COMPLETED', label: `Tuntas (${eskulProgress?.meta?.completed_count || 0})` },
                  { id: 'PENDING', label: `Belum Tuntas (${eskulProgress?.meta?.pending_count || 0})` },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEskulFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition shrink-0 cursor-pointer ${
                      eskulFilter === f.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredEskuls.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                  Tidak ada ekstrakurikuler yang sesuai dengan filter.
                </div>
              ) : (
                filteredEskuls.map((ek: any) => (
                  <div
                    key={ek.jenis_kegiatan_id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {ek.is_locked ? (
                        <Lock className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : ek.is_completed ? (
                        <CheckCircle2 className="w-5 h-5 text-sky-500 shrink-0" />
                      ) : (
                        <Clock className="w-5 h-5 text-amber-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-black text-slate-900 truncate">{ek.nama_eskul}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Pembina:{' '}
                          {ek.pembina_names?.length > 0 ? ek.pembina_names.join(', ') : 'Belum Ditetapkan'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-black border ${
                          ek.is_completed
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {ek.graded_count}/{ek.total_anggota} ({ek.percentage}%)
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-black border ${
                          ek.is_locked
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {ek.is_locked ? 'TERKUNCI' : 'BELUM DIKUNCI'}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {activeTab === 'GURU_MAPEL' && (
          <>
            {/* 4 Summary Cards (Klik untuk Memfilter) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              {
                id: 'completed' as StatusFilter,
                title: 'Tuntas 100%',
                value: meta.guru_completed || 0,
                desc: 'Guru selesai tanpa remedial',
                icon: CheckCircle2,
                border: 'border-emerald-200 hover:border-emerald-400',
                activeRing: 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/40',
                text: 'text-emerald-700',
              },
              {
                id: 'needs_remedial' as StatusFilter,
                title: 'Perlu Remedial',
                value: meta.guru_remedial || 0,
                desc: 'Lengkap, ada nilai < KKM',
                icon: AlertTriangle,
                border: 'border-orange-200 hover:border-orange-400',
                activeRing: 'ring-2 ring-orange-500 border-orange-500 bg-orange-50/40',
                text: 'text-orange-700',
              },
              {
                id: 'partial' as StatusFilter,
                title: 'Dalam Proses',
                value: meta.guru_partial || 0,
                desc: 'Sebagian rombel/komponen',
                icon: Clock,
                border: 'border-amber-200 hover:border-amber-400',
                activeRing: 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/40',
                text: 'text-amber-700',
              },
              {
                id: 'empty' as StatusFilter,
                title: 'Belum Input',
                value: meta.guru_empty || 0,
                desc: 'Belum ada nilai masuk',
                icon: AlertCircle,
                border: 'border-rose-200 hover:border-rose-400',
                activeRing: 'ring-2 ring-rose-500 border-rose-500 bg-rose-50/40',
                text: 'text-rose-700',
              },
            ] as const
          ).map((card) => {
            const Icon = card.icon;
            const isActive = statusFilter === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setStatusFilter((prev) => (prev === card.id ? 'all' : card.id))}
                className={`text-left bg-white rounded-2xl border p-3.5 shadow-2xs transition cursor-pointer ${
                  isActive ? card.activeRing : card.border
                }`}
              >
                <div className={`flex items-center justify-between ${card.text} text-[11px] font-bold`}>
                  <span>{card.title}</span>
                  <Icon size={15} />
                </div>
                <p className={`mt-1 text-2xl font-black ${card.text}`}>{card.value}</p>
                <p className="text-[10px] text-slate-400">{card.desc}</p>
              </button>
            );
          })}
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
                {
                  id: 'all',
                  label: `Semua (${teachers.length})`,
                  activeClass: 'bg-slate-900 text-white border-slate-900',
                  idleClass: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200',
                  dotClass: '',
                },
                {
                  id: 'completed',
                  label: `Tuntas 100% (${meta.guru_completed || 0})`,
                  activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
                  idleClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
                  dotClass: 'bg-emerald-500',
                },
                {
                  id: 'needs_remedial',
                  label: `Perlu Remedial (${meta.guru_remedial || 0})`,
                  activeClass: 'bg-orange-600 text-white border-orange-600 shadow-xs',
                  idleClass: 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100',
                  dotClass: 'bg-orange-500',
                },
                {
                  id: 'partial',
                  label: `Dalam Proses (${meta.guru_partial || 0})`,
                  activeClass: 'bg-amber-500 text-white border-amber-500 shadow-xs',
                  idleClass: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100',
                  dotClass: 'bg-amber-500',
                },
                {
                  id: 'empty',
                  label: `Belum Input (${meta.guru_empty || 0})`,
                  activeClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
                  idleClass: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
                  dotClass: 'bg-rose-500',
                },
              ] as Array<{ id: StatusFilter; label: string; activeClass: string; idleClass: string; dotClass: string }>
            ).map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    active ? pill.activeClass : pill.idleClass
                  }`}
                >
                  {pill.dotClass && (
                    <span className={`w-2 h-2 rounded-full ${active ? 'bg-white' : pill.dotClass}`} />
                  )}
                  <span>{pill.label}</span>
                </button>
              );
            })}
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
                      <PersonPhoto name={guru.nama_guru} foto={guru.foto} variant="circle" size="sm" />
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
          </>
        )}

        <footer className="pt-4 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <BookOpen size={12} />
          <span>Data sinkron real-time dengan Kurikulum &amp; Dashboard Guru • Absenta</span>
        </footer>
      </main>
    </div>
  );
};

export default PublicRaporProgressPage;
