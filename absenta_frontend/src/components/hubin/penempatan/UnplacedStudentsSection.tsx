import React from 'react';
import { UserPlus, CheckCircle2, AlertCircle, Loader2, ChevronLeft, ChevronRight, GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui';

export interface UnplacedStudentItem {
  id: string;
  siswa_id: string;
  siswa_akademik_id: string;
  nama_siswa: string;
  nis: string;
  nisn: string;
  foto?: string | null;
  no_hp_siswa?: string | null;
  no_hp_ortu?: string | null;
  kelas_id: string;
  nama_kelas: string;
  tingkat: string;
  jurusan_id?: string | null;
  nama_jurusan: string;
  singkatan_jurusan: string;
}

interface UnplacedStudentsSectionProps {
  list: UnplacedStudentItem[];
  total: number;
  isLoading: boolean;
  tingkat: string;
  tingkatCounts: Record<string, number>;
  onChangeTingkat: (tingkat: string) => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  canManage: boolean;
  onQuickPlot: (student: UnplacedStudentItem) => void;
  onOpenBulkPlot: () => void;
}

export const UnplacedStudentsSection: React.FC<UnplacedStudentsSectionProps> = ({
  list,
  total,
  isLoading,
  tingkat,
  tingkatCounts,
  onChangeTingkat,
  page,
  totalPages,
  onPageChange,
  canManage,
  onQuickPlot,
  onOpenBulkPlot,
}) => {
  const tingkatOptions = [
    { key: 'XII', label: 'Kelas XII', count: tingkatCounts?.XII ?? 0 },
    { key: 'XI', label: 'Kelas XI', count: tingkatCounts?.XI ?? 0 },
    { key: 'ALL', label: 'Semua Tingkat', count: tingkatCounts?.ALL ?? total },
  ];

  return (
    <div className="p-3 sm:p-4 space-y-3">
      {/* Sub-header: Tingkat Filter Pills + Bulk Action */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1 flex items-center gap-1">
            <GraduationCap size={13} />
            Tingkat:
          </span>
          {tingkatOptions.map((opt) => {
            const active = tingkat === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onChangeTingkat(opt.key)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  active
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}{' '}
                <span
                  className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>

        {canManage && total > 0 && (
          <Button
            type="button"
            variant="ecosystem"
            size="sm"
            onClick={onOpenBulkPlot}
            className="h-8 px-3 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus size={14} />
            Ploting Kolektif
          </Button>
        )}
      </div>

      {/* Loading */}
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 size={22} className="animate-spin text-amber-600" />
          <span>Memeriksa daftar siswa yang belum diploting PKL...</span>
        </div>
      ) : list.length === 0 ? (
        <div className="py-10 px-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/50 text-center space-y-1.5">
          <CheckCircle2 size={28} className="mx-auto text-emerald-600 dark:text-emerald-400" />
          <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
            Semua siswa sudah diploting PKL!
          </div>
          <p className="text-xs text-emerald-700/90 dark:text-emerald-300/80">
            Tidak ditemukan siswa aktif pada filter tingkat &amp; kelas ini yang belum memiliki penempatan PKL.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Siswa</th>
                  <th className="py-2.5 px-3">Kelas</th>
                  <th className="py-2.5 px-3">Program / Jurusan</th>
                  <th className="py-2.5 px-3 text-center">Status PKL</th>
                  {canManage && <th className="py-2.5 px-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {list.map((student, idx) => (
                  <tr
                    key={student.siswa_id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px]">
                      {(page - 1) * 50 + idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-700 dark:text-rose-300 font-bold text-xs shrink-0">
                          {student.nama_siswa.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white uppercase truncate">
                            {student.nama_siswa}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            NIS: {student.nis} {student.nisn && student.nisn !== '-' ? `• NISN: ${student.nisn}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                      {student.nama_kelas}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      {student.nama_jurusan}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30">
                        <AlertCircle size={11} />
                        Belum Diploting
                      </span>
                    </td>
                    {canManage && (
                      <td className="py-2.5 px-3 text-right">
                        <Button
                          type="button"
                          size="xs"
                          variant="ecosystem"
                          onClick={() => onQuickPlot(student)}
                          className="h-7 px-2.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserPlus size={12} />
                          Ploting
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="sm:hidden space-y-2">
            {list.map((student) => (
              <div
                key={student.siswa_id}
                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900 dark:text-white uppercase truncate">
                    {student.nama_siswa}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {student.nama_kelas} • NIS {student.nis}
                  </div>
                  <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30">
                    <AlertCircle size={10} /> Belum Diploting
                  </span>
                </div>
                {canManage && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ecosystem"
                    onClick={() => onQuickPlot(student)}
                    className="h-8 px-2.5 text-xs font-bold rounded-xl shrink-0 inline-flex items-center gap-1"
                  >
                    <UserPlus size={12} />
                    Ploting
                  </Button>
                )}
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong> ({total} siswa belum diploting)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                  className="h-7 px-2 rounded-lg"
                >
                  <ChevronLeft size={14} />
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => onPageChange(page + 1)}
                  className="h-7 px-2 rounded-lg"
                >
                  <ChevronRight size={14} />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
