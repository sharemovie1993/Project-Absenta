import React, { useMemo, useState } from 'react';
import { Users, Search, UserCheck, Monitor } from 'lucide-react';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';

export interface ClassroomSeatStudent {
  id: string;
  nama: string;
  jenis_kelamin?: string | null;
  foto?: string | null;
}

export interface ClassroomSeatingLayoutProps {
  kelasNama: string;
  tingkat?: number;
  waliKelas?: { nama: string; foto?: string | null } | null;
  students: ClassroomSeatStudent[];
  accentColor?: string;
  className?: string;
}

function getInitials(name: string): string {
  return (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

/**
 * Komponen Bersama (Reusable) Visualisasi Denah Meja Duduk Ruang Kelas:
 * - Papan tulis + Meja Guru/Wali Kelas di sisi depan
 * - Formasi meja berpasangan (2 siswa per meja) lengkap dengan foto & nama siswa
 * Dapat dipakai ulang di Portal Publik Jurusan, Dashboard Kaprog, dan Dashboard Wali Kelas.
 */
export const ClassroomSeatingLayout: React.FC<ClassroomSeatingLayoutProps> = React.memo(
  ({ kelasNama, tingkat, waliKelas, students, accentColor = '#2563eb', className }) => {
    const [search, setSearch] = useState('');
    const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
    const [walasPhotoBroken, setWalasPhotoBroken] = useState(false);

    const filteredStudents = useMemo(() => {
      const q = search.trim().toLowerCase();
      if (!q) return students;
      return students.filter((s) => s.nama.toLowerCase().includes(q));
    }, [students, search]);

    // Kelompokkan siswa menjadi meja berpasangan (2 kursi per meja)
    const desks = useMemo(() => {
      const result: Array<{ deskNo: number; left: ClassroomSeatStudent; right?: ClassroomSeatStudent }> = [];
      for (let i = 0; i < filteredStudents.length; i += 2) {
        result.push({
          deskNo: Math.floor(i / 2) + 1,
          left: filteredStudents[i],
          right: filteredStudents[i + 1],
        });
      }
      return result;
    }, [filteredStudents]);

    const lakiCount = useMemo(
      () =>
        students.filter((s) => {
          const jk = String(s.jenis_kelamin || '').trim().toUpperCase();
          return jk === 'L' || jk.startsWith('LAKI');
        }).length,
      [students]
    );
    const perempuanCount = students.length - lakiCount;

    const renderSeat = (student: ClassroomSeatStudent | undefined, seatIndex: number) => {
      if (!student) {
        return (
          <div className="flex-1 rounded-xl border border-dashed border-slate-200 dark:border-slate-700/70 bg-slate-50/50 dark:bg-slate-900/30 p-2 flex flex-col items-center justify-center min-h-[84px] text-[10px] text-slate-400">
            Kursi Kosong
          </div>
        );
      }

      const jk = String(student.jenis_kelamin || '').trim().toUpperCase();
      const isFemale = jk === 'P' || jk.startsWith('PEREMPUAN');
      const photoUrl = student.foto && !brokenPhotos[student.id] ? resolveProfilePhotoUrl(student.foto) : '';

      return (
        <div className="flex-1 min-w-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 p-2 flex flex-col items-center text-center gap-1.5 shadow-2xs hover:border-blue-400 transition">
          <div className="relative">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={student.nama}
                loading="lazy"
                decoding="async"
                onError={() => setBrokenPhotos((prev) => ({ ...prev, [student.id]: true }))}
                className="w-11 h-11 rounded-full object-cover border-2 border-slate-100 dark:border-slate-800 shadow-2xs"
              />
            ) : (
              <div
                className={cn(
                  'w-11 h-11 rounded-full flex items-center justify-center text-xs font-extrabold border-2 shadow-2xs',
                  isFemale
                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                    : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                )}
              >
                {getInitials(student.nama)}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded-md bg-slate-800 text-white text-[9px] font-bold leading-tight">
              {String(seatIndex).padStart(2, '0')}
            </span>
          </div>

          <div
            title={student.nama}
            className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight line-clamp-2 w-full"
          >
            {student.nama}
          </div>
        </div>
      );
    };

    return (
      <div
        className={cn(
          'rounded-3xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5',
          className
        )}
      >
        {/* Header Kelas & Pencarian */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                style={{ backgroundColor: `${accentColor}18`, color: accentColor }}
                className="px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wide"
              >
                Denah Ruang Kelas
              </span>
              {tingkat && (
                <span className="text-[11px] font-semibold text-slate-500">Tingkat {tingkat}</span>
              )}
            </div>
            <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
              {kelasNama}
            </h4>
            <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5 flex-wrap">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <Users className="w-3.5 h-3.5 text-blue-600" />
                {students.length} Siswa
              </span>
              <span>•</span>
              <span>Laki-laki: <strong>{lakiCount}</strong></span>
              <span>•</span>
              <span>Perempuan: <strong>{perempuanCount}</strong></span>
            </div>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label={`Cari nama siswa di kelas ${kelasNama}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa di kelas..."
              className="w-full min-h-[38px] pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Area Depan Kelas: Papan Tulis & Meja Guru / Wali Kelas */}
        <div className="rounded-2xl bg-white dark:bg-slate-950 border border-slate-200/90 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex-1 w-full sm:w-auto">
            <div className="h-11 rounded-xl bg-slate-800 dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 flex items-center justify-center gap-2 text-xs font-bold text-slate-100 tracking-wide shadow-inner">
              <Monitor className="w-4 h-4 text-emerald-400" />
              <span>PAPAN TULIS / AREA PENGAJAR</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 shrink-0 w-full sm:w-auto">
            {waliKelas?.foto && !walasPhotoBroken ? (
              <img
                src={resolveProfilePhotoUrl(waliKelas.foto)}
                alt={waliKelas.nama}
                loading="lazy"
                decoding="async"
                onError={() => setWalasPhotoBroken(true)}
                className="w-9 h-9 rounded-full object-cover border border-amber-300 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Meja Guru / Wali Kelas
              </div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate max-w-[200px]">
                {waliKelas?.nama || 'Belum Ditentukan'}
              </div>
            </div>
          </div>
        </div>

        {/* Grid Meja Duduk Siswa (Formasi 2 Kursi per Meja × 4 Lajur) */}
        {desks.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-950/40">
            {students.length === 0
              ? 'Belum ada data siswa aktif pada rombel ini.'
              : `Tidak ada siswa dengan nama "${search}" di kelas ${kelasNama}.`}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {desks.map((desk) => (
              <div
                key={desk.deskNo}
                className="rounded-2xl bg-amber-50/40 dark:bg-slate-950/70 border border-amber-200/70 dark:border-slate-800 p-2.5 space-y-2 shadow-2xs"
              >
                {/* Permukaan Meja Kayu Visual */}
                <div className="h-2 rounded-full bg-amber-300/70 dark:bg-amber-700/50 flex items-center justify-center">
                  <span className="sr-only">Meja {desk.deskNo}</span>
                </div>
                {/* 2 Kursi Siswa */}
                <div className="flex items-stretch gap-2">
                  {renderSeat(desk.left, (desk.deskNo - 1) * 2 + 1)}
                  {renderSeat(desk.right, (desk.deskNo - 1) * 2 + 2)}
                </div>
                <div className="text-center text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  Meja {desk.deskNo}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
);

ClassroomSeatingLayout.displayName = 'ClassroomSeatingLayout';
