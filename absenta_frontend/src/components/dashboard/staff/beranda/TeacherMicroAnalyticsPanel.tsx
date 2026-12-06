import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  Sparkles,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  dashboardHolisticApi,
  type TeacherMicroDiagnosis,
  type TeacherMicroStudentRow,
} from '@/api/dashboard-holistic.api';
import { cn } from '@/lib/utils';
import { TeacherRefleksiKelasCard } from './TeacherRefleksiKelasCard';

export interface TeacherMicroAnalyticsPanelProps {
  guruId?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  selectedKelasId?: string;
  kkm?: number;
}

export const TeacherMicroAnalyticsPanel: React.FC<TeacherMicroAnalyticsPanelProps> = React.memo(({
  guruId,
  tahunPelajaranId,
  semesterId,
  selectedKelasId = 'all',
  kkm = 70,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [diagFilter, setDiagFilter] = useState<'ALL' | Exclude<TeacherMicroDiagnosis, 'TUNTAS_AMAN'>>('ALL');

  const { data: res, isLoading } = useQuery({
    queryKey: ['teacher-micro-analytics', guruId || '', tahunPelajaranId || '', semesterId || '', kkm],
    queryFn: () =>
      dashboardHolisticApi.getTeacherMicro({
        guru_id: guruId,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        kkm,
      }),
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const data = res?.data;

  const filteredClasses = useMemo(() => {
    const list = data?.class_comparison || [];
    if (selectedKelasId && selectedKelasId !== 'all') {
      return list.filter((c) => c.kelas_id === selectedKelasId);
    }
    return list;
  }, [data?.class_comparison, selectedKelasId]);

  const filteredStudents = useMemo(() => {
    let list = data?.priority_students || [];
    if (selectedKelasId && selectedKelasId !== 'all') {
      list = list.filter((s) => s.kelas_id === selectedKelasId);
    }
    if (diagFilter !== 'ALL') {
      list = list.filter((s) => s.diagnosis === diagFilter);
    }
    return list;
  }, [data?.priority_students, selectedKelasId, diagFilter]);

  const handleCopyWalasReport = (s: TeacherMicroStudentRow) => {
    const msg =
      `Yth. Wali Kelas ${s.nama_kelas},\n` +
      `Mohon bantuannya untuk pemantauan siswa berikut pada mapel ${s.nama_mapel}:\n` +
      `- Nama: ${s.nama_siswa}${s.nis ? ` (${s.nis})` : ''}\n` +
      `- Kehadiran Mapel: ${s.hadir_pct != null ? `${s.hadir_pct}%` : '-'} (Alpa ${s.alpa_count}×)\n` +
      `- Nilai Saat Ini: ${s.nilai != null ? s.nilai : 'Belum dinilai'}\n` +
      `- Catatan: ${s.action_hint}\nTerima kasih.`;
    navigator.clipboard.writeText(msg);
    toast.success(`Laporan ${s.nama_siswa} disalin — siap dikirim ke Wali Kelas.`);
  };

  if (isLoading) {
    return (
      <div className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
    );
  }

  if (!data || data.meta.total_kelas_mapel === 0) {
    return null;
  }

  const { summary } = data;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
      {/* Header & Ringkasan 3 Diagnosa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            Analitik Mikro Mapel Saya (Kehadiran vs Nilai)
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setDiagFilter((prev) => (prev === 'MASALAH_KEHADIRAN' ? 'ALL' : 'MASALAH_KEHADIRAN'))}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors',
              diagFilter === 'MASALAH_KEHADIRAN'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
            )}
            title="Nilai merah sekaligus alpa tinggi — perlu koordinasi Wali Kelas"
          >
            <UserX className="w-3 h-3" />
            Masalah Kehadiran ({summary.masalah_kehadiran})
          </button>
          <button
            type="button"
            onClick={() => setDiagFilter((prev) => (prev === 'BUTUH_REMEDIAL_MATERI' ? 'ALL' : 'BUTUH_REMEDIAL_MATERI'))}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors',
              diagFilter === 'BUTUH_REMEDIAL_MATERI'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
            )}
            title="Hadir baik tetapi nilai belum tuntas — fokus pendampingan materi"
          >
            <BookOpen className="w-3 h-3" />
            Butuh Remedial Materi ({summary.butuh_remedial_materi})
          </button>
          <button
            type="button"
            onClick={() => setDiagFilter((prev) => (prev === 'RAWAN_ALPA' ? 'ALL' : 'RAWAN_ALPA'))}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors',
              diagFilter === 'RAWAN_ALPA'
                ? 'bg-indigo-600 text-white'
                : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
            )}
            title="Nilai masih aman tetapi alpa mulai tinggi"
          >
            <AlertTriangle className="w-3 h-3" />
            Rawan Alpa ({summary.rawan_alpa})
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title={expanded ? 'Ciutkan panel analitik' : 'Tampilkan detail analitik'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          {/* Kolom Kiri (5): Perbandingan Antar-Kelas yang Diampu */}
          <div className="lg:col-span-5 space-y-2">
            <p className="text-[10.5px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-indigo-500" />
              Perbandingan Kelas Diampu
            </p>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {filteredClasses.map((c) => {
                const avgVal = c.avg_nilai ?? 0;
                const hadirVal = c.avg_hadir_pct ?? 0;
                return (
                  <div
                    key={`${c.kelas_id}::${c.mapel_id}`}
                    className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {c.nama_kelas}
                        <span className="ml-1.5 text-[10.5px] font-medium text-slate-400">
                          {c.nama_mapel}
                        </span>
                      </span>
                      <span className="text-[11px] font-black shrink-0">
                        <span className={avgVal >= kkm ? 'text-emerald-600' : 'text-rose-600'}>
                          Nilai {c.avg_nilai != null ? c.avg_nilai : '—'}
                        </span>
                        <span className="text-slate-300 mx-1">|</span>
                        <span className="text-indigo-600">
                          Hadir {c.avg_hadir_pct != null ? `${c.avg_hadir_pct}%` : '—'}
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-slate-700 overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          avgVal >= kkm ? 'bg-emerald-500' : avgVal > 0 ? 'bg-rose-500' : 'bg-indigo-400'
                        )}
                        style={{ width: `${Math.min(100, c.avg_nilai != null ? avgVal : hadirVal)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{c.total_siswa} siswa</span>
                      <span>
                        {c.merah_count > 0 ? `${c.merah_count} merah` : '0 merah'} &bull; {c.alpa_total} alpa
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Kolom Kanan (7): Diagnosa Siswa Prioritas (Kehadiran vs Nilai) */}
          <div className="lg:col-span-7 space-y-2 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-3 lg:pt-0 lg:pl-4">
            <p className="text-[10.5px] font-black uppercase tracking-wider text-slate-400">
              Diagnosa Siswa ({filteredStudents.length})
            </p>
            {filteredStudents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Tidak ada siswa dengan indikasi masalah kehadiran atau remedial pada filter ini.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900">
                    <tr>
                      <th className="py-1.5 pr-2">Siswa</th>
                      <th className="py-1.5 px-2">Hadir</th>
                      <th className="py-1.5 px-2">Nilai</th>
                      <th className="py-1.5 px-2">Diagnosa</th>
                      <th className="py-1.5 pl-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredStudents.slice(0, 15).map((s) => (
                      <tr key={`${s.siswa_id}::${s.mapel_id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-1.5 pr-2">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate max-w-[160px]">
                            {s.nama_siswa}
                          </p>
                          <p className="text-[10px] text-slate-400">{s.nama_kelas}</p>
                        </td>
                        <td className="py-1.5 px-2 font-bold">
                          <span>{s.hadir_pct != null ? `${s.hadir_pct}%` : '—'}</span>
                          {s.alpa_count > 0 && (
                            <span className="ml-1 text-[10px] text-rose-600">({s.alpa_count}A)</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 font-black">
                          <span className={s.nilai != null && s.nilai < kkm ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'}>
                            {s.nilai != null ? s.nilai : '—'}
                          </span>
                        </td>
                        <td className="py-1.5 px-2">
                          <span
                            className={cn(
                              'inline-block px-2 py-0.5 rounded-md text-[10px] font-bold',
                              s.diagnosis === 'MASALAH_KEHADIRAN'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                : s.diagnosis === 'BUTUH_REMEDIAL_MATERI'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                            )}
                            title={s.action_hint}
                          >
                            {s.diagnosis === 'MASALAH_KEHADIRAN'
                              ? 'Masalah Kehadiran'
                              : s.diagnosis === 'BUTUH_REMEDIAL_MATERI'
                              ? 'Remedial Materi'
                              : 'Rawan Alpa'}
                          </span>
                        </td>
                        <td className="py-1.5 pl-2 text-right">
                          {s.diagnosis !== 'BUTUH_REMEDIAL_MATERI' && (
                            <button
                              type="button"
                              onClick={() => handleCopyWalasReport(s)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 text-[10px] font-bold cursor-pointer transition-colors"
                              title="Salin ringkasan untuk dilaporkan ke Wali Kelas"
                            >
                              <Copy className="w-2.5 h-2.5" />
                              Lapor Walas
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cermin Refleksi Kelas Anonim (Exit Ticket) */}
      {expanded && (
        <TeacherRefleksiKelasCard
          guruId={guruId}
          classOptions={filteredClasses}
        />
      )}
    </div>
  );
});

TeacherMicroAnalyticsPanel.displayName = 'TeacherMicroAnalyticsPanel';
