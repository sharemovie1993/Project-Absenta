import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Search, Table as TableIcon } from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { classroomApi } from '@/api/classroom.api';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { cn } from '@/lib/utils';

export interface ClassroomGradebookTabProps {
  kelasId: string;
  namaKelas: string;
  mapelId: string;
  namaMapel: string;
  tahunPelajaranId?: string;
  semesterId?: string;
}

export const ClassroomGradebookTab: React.FC<ClassroomGradebookTabProps> = ({
  kelasId,
  namaKelas,
  mapelId,
  namaMapel,
  tahunPelajaranId,
  semesterId,
}) => {
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);

  const { data: res, isLoading } = useQuery({
    queryKey: ['classroom-gradebook', kelasId, mapelId, tahunPelajaranId || '', semesterId || ''],
    queryFn: () =>
      classroomApi.getCourseGradebook(kelasId, mapelId, {
        ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
        ...(semesterId ? { semester_id: semesterId } : {}),
      }),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const gradebook = res?.data;
  const columns = gradebook?.columns || [];
  const rows = gradebook?.rows || [];

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (q && !r.nama_siswa.toLowerCase().includes(q) && !(r.nis || '').toLowerCase().includes(q)) {
        return false;
      }
      if (onlyMissing && r.completed_count >= r.total_columns) {
        return false;
      }
      return true;
    });
  }, [rows, search, onlyMissing]);

  const handleExportExcel = () => {
    if (rows.length === 0) {
      toast.error('Belum ada data siswa untuk diekspor.');
      return;
    }
    const header = [
      'No',
      'NIS',
      'Nama Siswa',
      ...columns.map((c) => `[${c.kind}] ${c.title}`),
      'Selesai',
      'Rata-rata',
    ];
    const body = filteredRows.map((r, idx) => [
      idx + 1,
      r.nis || '-',
      r.nama_siswa,
      ...columns.map((c) => {
        const cell = r.scores[c.id];
        if (!cell) return '-';
        if (cell.value !== null) return cell.value;
        return cell.status === 'BELUM_KUMPUL' || cell.status === 'STANDBY' ? 'Belum' : 'Menunggu Nilai';
      }),
      `${r.completed_count}/${r.total_columns}`,
      r.average !== null ? r.average : '-',
    ]);

    const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Classroom');
    const safeName = `Rekap_${namaKelas}_${namaMapel}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
    XLSX.writeFile(wb, `${safeName}.xlsx`);
    toast.success('Rekap Nilai Classroom berhasil diekspor ke Excel.');
  };

  if (isLoading) {
    return <div className="h-56 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />;
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h4 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <TableIcon className="w-4 h-4 text-indigo-600" />
            Matriks Rekap Nilai Kelas ({namaKelas} &bull; {namaMapel})
          </h4>
          <p className="text-[11px] text-slate-500">
            Gabungan seluruh Tugas Classroom, Latihan PG, &amp; CBT pada TP {gradebook?.meta.tahun_pelajaran || '-'} ({gradebook?.meta.semester || '-'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari siswa / NIS..."
              className="pl-7 pr-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 w-44"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyMissing((v) => !v)}
            className={cn(
              'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors',
              onlyMissing
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            )}
          >
            Ada Tugas Kosong
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {columns.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">
          Belum ada tugas wajib kumpul maupun ujian CBT pada kelas &amp; periode akademik ini.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-xl">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-left">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 font-black text-slate-700 dark:text-slate-200 min-w-[200px] border-r border-slate-200/80 dark:border-slate-700">
                  Siswa ({filteredRows.length})
                </th>
                {columns.map((col) => (
                  <th
                    key={col.id}
                    className="px-3 py-2 font-bold text-slate-600 dark:text-slate-300 min-w-[130px] max-w-[170px] border-r border-slate-100 dark:border-slate-800"
                    title={col.title}
                  >
                    <div className="flex items-center gap-1 mb-0.5">
                      <span
                        className={cn(
                          'px-1.5 py-0.2 rounded text-[9px] font-black uppercase',
                          col.kind === 'CBT'
                            ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                            : col.kind === 'PG'
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        )}
                      >
                        {col.kind}
                      </span>
                      {col.sumatif_slot && (
                        <span className="text-[9px] font-bold text-emerald-600">S{col.sumatif_slot}</span>
                      )}
                    </div>
                    <p className="truncate font-bold text-[11px]">{col.title}</p>
                  </th>
                ))}
                <th className="px-3 py-2.5 font-black text-center text-slate-700 dark:text-slate-200 whitespace-nowrap border-r border-slate-100 dark:border-slate-800">
                  Selesai
                </th>
                <th className="px-3 py-2.5 font-black text-center text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                  Rata-rata
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRows.map((row) => (
                <tr key={row.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 border-r border-slate-200/80 dark:border-slate-700">
                    <div className="flex items-center gap-2 min-w-0">
                      <PersonPhoto name={row.nama_siswa} foto={row.foto} variant="circle" size="sm" />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{row.nama_siswa}</p>
                        <p className="text-[10px] text-slate-400">NIS {row.nis || '-'}</p>
                      </div>
                    </div>
                  </td>
                  {columns.map((col) => {
                    const cell = row.scores[col.id];
                    const val = cell?.value ?? null;
                    const st = cell?.status || 'BELUM_KUMPUL';
                    return (
                      <td
                        key={col.id}
                        className="px-3 py-2 text-center border-r border-slate-100 dark:border-slate-800"
                      >
                        {val !== null ? (
                          <span
                            className={cn(
                              'inline-block px-2 py-0.5 rounded-md font-black text-[11px]',
                              val >= 75
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            )}
                          >
                            {val}
                          </span>
                        ) : st === 'BELUM_KUMPUL' || st === 'STANDBY' ? (
                          <span className="text-[10.5px] font-bold text-rose-500">Belum</span>
                        ) : (
                          <span className="text-[10.5px] font-bold text-blue-600">Menunggu</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-center font-bold text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800">
                    {row.completed_count}/{row.total_columns}
                  </td>
                  <td className="px-3 py-2 text-center font-black text-indigo-700 dark:text-indigo-300">
                    {row.average !== null ? row.average : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
