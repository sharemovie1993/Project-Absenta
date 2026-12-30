import React, { useState, useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, BookOpen, BookMarked, ChevronLeft, ChevronRight, Printer, X, User, GraduationCap, Award, Briefcase, Heart, MapPin, Phone, Calendar, FileText } from 'lucide-react';
import { BukuIndukPrintModal } from './BukuIndukPrintModal';
import { KlapperPrintModal } from './KlapperPrintModal';
import { SuratKeteranganModal } from '@/components/correspondence/surat-keterangan/SuratKeteranganModal';
import { resolveProfilePhotoUrl } from '@/lib/utils';

import { useAcademicFilter, AcademicFilterToolbar } from '@/components/common/academic-filter';
import { Loader, SectionCard } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import {
  bukuIndukApi,
  bukuIndukQueryKeys,
  type BukuIndukListItem,
  type KlapperListItem,
  type BukuIndukBiodataCompleteness,
} from '@/api/academic/buku-induk.api';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface UniversalBukuIndukViewProps {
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

type ActiveTab = 'induk' | 'klapper';

// ─── Status Badge ─────────────────────────────────────────────────────────────

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function StatusBadge({ status }: { status: string }) {
  const upper = (status || '').toUpperCase();
  const colorMap: Record<string, string> = {
    AKTIF: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    LULUS: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    ALUMNI: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    PINDAH: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    MUTASI: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    MUTASI_KELUAR: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    KELUAR: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    DO: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    DROP_OUT: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    MENGUNDURKAN_DIRI: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    CALON: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  };
  const cls = colorMap[upper] ?? 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${cls}`}>
      {status || '-'}
    </span>
  );
}

function BiodataBadge({ info }: { info?: BukuIndukBiodataCompleteness }) {
  if (!info) return <span className="text-slate-300 dark:text-slate-600 italic text-xs">—</span>;
  const cls = info.isComplete
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
    : info.percent >= 60
    ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
    : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
  const title = info.isComplete
    ? '10/10 butir wajib Buku Induk & Sampul Rapor lengkap (siap cetak)'
    : `Belum lengkap (${info.filledCount}/${info.totalFields}). Kurang: ${info.missingFields.join(', ')}`;
  return (
    <span
      title={title}
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${cls}`}
    >
      {info.isComplete ? `${info.filledCount}/${info.totalFields} Siap` : `${info.filledCount}/${info.totalFields}`}
    </span>
  );
}

function DateLifecycleCell({
  tanggalMasuk,
  tanggalKeluar,
  alasanKeluar,
  status,
}: {
  tanggalMasuk?: string;
  tanggalKeluar?: string | null;
  alasanKeluar?: string | null;
  status?: string;
}) {
  const fmt = (val?: string | null) =>
    val ? new Date(val).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
  const masukStr = fmt(tanggalMasuk);
  const keluarStr = fmt(tanggalKeluar);
  const isLulus = (status || '').toUpperCase() === 'LULUS' || (status || '').toUpperCase() === 'ALUMNI';
  return (
    <div className="space-y-0.5 text-xs">
      <div className="text-slate-600 dark:text-slate-400 whitespace-nowrap">
        {masukStr ? (
          <span>{masukStr}</span>
        ) : (
          <span className="text-slate-300 dark:text-slate-600 italic">—</span>
        )}
      </div>
      {(keluarStr || alasanKeluar) && (
        <div
          className={`text-[10.5px] font-semibold truncate max-w-[190px] ${
            isLulus ? 'text-blue-600 dark:text-blue-400' : 'text-amber-700 dark:text-amber-400'
          }`}
          title={`${isLulus ? 'Lulus' : 'Keluar'}: ${keluarStr || '-'}${alasanKeluar ? ` • ${alasanKeluar}` : ''}`}
        >
          {isLulus ? 'Lulus' : 'Keluar'}: {keluarStr || '-'}
          {alasanKeluar ? ` • ${alasanKeluar}` : ''}
        </div>
      )}
    </div>
  );
}

// ─── Pagination ───────────────────────────────────────────────────────────────

interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  limitOptions?: number[];
  onPageChange: (p: number) => void;
  onLimitChange?: (l: number) => void;
}

function Pagination({
  page,
  totalPages,
  total,
  limit,
  limitOptions = [15, 25, 50, 100],
  onPageChange,
  onLimitChange,
}: PaginationProps) {
  if (total <= 0) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 dark:border-slate-800">
      <div className="flex items-center gap-3 flex-wrap">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Menampilkan <span className="font-bold text-slate-700 dark:text-slate-300">{start}–{end}</span> dari{' '}
          <span className="font-bold text-slate-700 dark:text-slate-300">{total}</span> data
        </p>
        {onLimitChange && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Baris:</span>
            <select
              value={limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              className="text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {limitOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / hal
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>
          {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
            let p = i + 1;
            if (totalPages > 5) {
              if (page <= 3) p = i + 1;
              else if (page >= totalPages - 2) p = totalPages - 4 + i;
              else p = page - 2 + i;
            }
            return (
              <button
                type="button"
                key={p}
                onClick={() => onPageChange(p)}
                className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  p === page
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {p}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Buku Induk Table ─────────────────────────────────────────────────────────

interface BukuIndukTableProps {
  data: BukuIndukListItem[];
  isLoading: boolean;
  onDetail: (id: string) => void;
  onPrint: (id: string) => void;
}

function BukuIndukTable({ data, isLoading, onDetail, onPrint }: BukuIndukTableProps) {
  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <Loader size="lg" />
      </div>
    );
  }

  if (!data.length) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-400 dark:text-slate-600">
        <BookOpen size={48} className="mb-3 opacity-40" />
        <p className="text-sm font-bold">Tidak ada data siswa ditemukan</p>
        <p className="text-xs mt-1">Coba ubah filter pencarian Anda</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700">
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest w-12">No.</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">NIS</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Nama Siswa</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">NISN</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Kelas</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Status</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest whitespace-nowrap">Biodata</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest whitespace-nowrap">Tgl. Masuk / Keluar</th>
            <th className="py-3 px-4 text-right text-[10px] font-black text-slate-500 uppercase tracking-widest">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.map((siswa, idx) => (
            <tr
              key={siswa.id}
              className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <td className="py-3 px-4 text-xs text-slate-400 dark:text-slate-500 font-mono">{idx + 1}</td>
              <td className="py-3 px-4 text-xs font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {siswa.nis || '-'}
              </td>
              <td className="py-3 px-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  {(siswa.foto || siswa.foto_url) ? (
                    <img
                      src={resolveProfilePhotoUrl(siswa.foto || siswa.foto_url)}
                      alt={siswa.nama_siswa}
                      className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 shrink-0 flex items-center justify-center text-white text-[10px] font-black">
                      {(siswa.nama_siswa || '?')[0].toUpperCase()}
                    </div>
                  )}
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                    {siswa.nama_siswa}
                  </span>
                </div>
              </td>
              <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                {siswa.nisn || <span className="text-slate-300 dark:text-slate-600 italic">—</span>}
              </td>
              <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                {siswa.Kelas?.nama_kelas || <span className="text-slate-300 dark:text-slate-600 italic">—</span>}
              </td>
              <td className="py-3 px-4">
                <StatusBadge status={siswa.status} />
              </td>
              <td className="py-3 px-4">
                <BiodataBadge info={siswa.biodataCompleteness} />
              </td>
              <td className="py-3 px-4">
                <DateLifecycleCell
                  tanggalMasuk={siswa.tanggal_masuk}
                  tanggalKeluar={siswa.tanggal_keluar}
                  alasanKeluar={siswa.alasan_keluar}
                  status={siswa.status}
                />
              </td>
              <td className="py-3 px-4 text-right">
                <div className="flex items-center justify-end gap-1">
                  <button
                    onClick={() => onDetail(siswa.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
                  >
                    <Eye size={13} />
                    Detail
                  </button>
                  <button
                    onClick={() => onPrint(siswa.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                  >
                    <Printer size={13} />
                    Cetak
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Buku Klapper Table ───────────────────────────────────────────────────────

interface KlapperTableProps {
  data: KlapperListItem[];
  isLoading: boolean;
  selectedHuruf: string;
  onDetail: (id: string) => void;
  onPrint: (id: string) => void;
}

function KlapperTable({ data, isLoading, selectedHuruf, onDetail, onPrint }: KlapperTableProps) {
  // Group data by first letter if no huruf filter selected (selalu dipanggil sebelum early return)
  const groupedData = useMemo(() => {
    if (!data.length) return {};
    if (selectedHuruf) return { [selectedHuruf]: data };
    const groups: Record<string, KlapperListItem[]> = {};
    data.forEach((item) => {
      const letter = (item.nama_siswa || '?')[0].toUpperCase();
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(item);
    });
    return groups;
  }, [data, selectedHuruf]);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <Loader size="lg" />
      </div>
    );
  }

  if (!data.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-400 dark:text-slate-600">
        <BookMarked size={48} className="mb-3 opacity-40" />
        <p className="text-sm font-bold">
          {selectedHuruf ? `Tidak ada siswa dengan huruf "${selectedHuruf}"` : 'Tidak ada data klapper ditemukan'}
        </p>
        <p className="text-xs mt-1">Coba pilih huruf lain</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700">
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest w-12">No.</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">NIS</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Nama Siswa</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">NISN</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Kelas</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Status</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest whitespace-nowrap">Biodata</th>
            <th className="py-3 px-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest whitespace-nowrap">Tgl. Masuk / Keluar</th>
            <th className="py-3 px-4 text-right text-[10px] font-black text-slate-500 uppercase tracking-widest">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {Object.entries(groupedData).sort(([a], [b]) => a.localeCompare(b)).map(([letter, items]) => (
            <React.Fragment key={letter}>
              {/* Letter separator row */}
              <tr className="bg-slate-50 dark:bg-slate-800/60">
                <td colSpan={9} className="py-2 px-4">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-black shadow-sm">
                    {letter}
                  </span>
                </td>
              </tr>
              {items.map((siswa, idx) => (
                <tr
                  key={siswa.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-3 px-4 text-xs text-slate-400 dark:text-slate-500 font-mono pl-8">
                    {siswa.klapperNo ?? siswa.klapper_no ?? (idx + 1)}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {siswa.nis || '-'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {(siswa.foto || siswa.foto_url) ? (
                        <img
                          src={resolveProfilePhotoUrl(siswa.foto || siswa.foto_url)}
                          alt={siswa.nama_siswa}
                          className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 shrink-0 flex items-center justify-center text-white text-[10px] font-black">
                          {(siswa.nama_siswa || '?')[0].toUpperCase()}
                        </div>
                      )}
                      <span className="font-semibold text-slate-800 dark:text-slate-200 max-w-[180px] truncate">
                        {siswa.nama_siswa}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                    {siswa.nisn || <span className="text-slate-300 dark:text-slate-600 italic">—</span>}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {siswa.Kelas?.nama_kelas || <span className="text-slate-300 dark:text-slate-600 italic">—</span>}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge status={siswa.status} />
                  </td>
                  <td className="py-3 px-4">
                    <BiodataBadge info={siswa.biodataCompleteness} />
                  </td>
                  <td className="py-3 px-4">
                    <DateLifecycleCell
                      tanggalMasuk={siswa.tanggal_masuk}
                      tanggalKeluar={siswa.tanggal_keluar}
                      alasanKeluar={siswa.alasan_keluar}
                      status={siswa.status}
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => onDetail(siswa.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
                      >
                        <Eye size={13} />
                        Detail
                      </button>
                      <button
                        onClick={() => onPrint(siswa.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                      >
                        <Printer size={13} />
                        Cetak
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Detail Panel 360° ───────────────────────────────────────────────────────

interface DetailPanel360Props {
  siswaId: string;
  onClose: () => void;
  onPrint: () => void;
  onTerbitkanSurat: () => void;
}

function InfoRow({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="flex gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
      <span className="text-[11px] text-slate-500 dark:text-slate-400 min-w-[130px] shrink-0">{label}</span>
      <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 break-words">
        {value !== undefined && value !== null && value !== '' ? String(value) : <span className="text-slate-300 dark:text-slate-600 font-normal italic">—</span>}
      </span>
    </div>
  );
}

function SectionTitle({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="flex items-center gap-2 mt-5 mb-2 first:mt-0">
      <Icon size={13} className="text-indigo-500 shrink-0" />
      <p className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">{label}</p>
    </div>
  );
}

function DetailPanel360({ siswaId, onClose, onPrint, onTerbitkanSurat }: DetailPanel360Props) {
  const { data, isLoading, isError } = useQuery({
    queryKey: bukuIndukQueryKeys.detail(siswaId),
    queryFn: () => bukuIndukApi.getDetail(siswaId),
    enabled: Boolean(siswaId),
    staleTime: 5 * 60 * 1000,
  });

  const siswa = data?.data;
  const akademikList: any[] = siswa?.SiswaAkademik || [];

  const formatDate = (val?: string | null) => {
    if (!val) return null;
    try { return new Date(val).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch { return val; }
  };

  const genderLabel = (g?: string | null) => {
    if (!g) return null;
    return g.toUpperCase().startsWith('L') ? 'Laki-laki' : 'Perempuan';
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-lg bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="min-w-0">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Detail Siswa</p>
          <p className="text-sm font-black text-slate-800 dark:text-slate-200 truncate">
            {siswa?.nama_siswa || 'Profil 360°'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0 ml-2">
          {siswa && (
            <>
              <button
                onClick={onTerbitkanSurat}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
                title="Terbitkan Surat Keterangan Siswa"
              >
                <FileText size={13} />
                Surat Keterangan
              </button>
              <button
                onClick={onPrint}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
              >
                <Printer size={13} />
                Cetak
              </button>
            </>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {isLoading && (
          <div className="flex flex-col items-center justify-center h-48 gap-3">
            <div className="animate-spin h-8 w-8 rounded-full border-2 border-indigo-600 border-t-transparent" />
            <p className="text-xs text-slate-400">Memuat profil siswa...</p>
          </div>
        )}

        {isError && (
          <div className="flex flex-col items-center justify-center h-48 text-red-400 gap-2">
            <p className="text-sm font-bold">Gagal memuat data</p>
            <p className="text-xs">Coba tutup dan buka kembali</p>
          </div>
        )}

        {siswa && (
          <div>
            {/* Foto + identitas singkat */}
            <div className="flex items-center gap-3 mb-4 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              {(siswa.foto || siswa.foto_url) ? (
                <img src={resolveProfilePhotoUrl(siswa.foto || siswa.foto_url)} alt={siswa.nama_siswa} className="w-14 h-14 rounded-full object-cover ring-2 ring-white dark:ring-slate-700 shrink-0" />
              ) : (
                <div className="w-14 h-14 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 flex items-center justify-center text-white text-xl font-black shrink-0">
                  {(siswa.nama_siswa || '?')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="font-black text-slate-900 dark:text-white text-sm truncate">{siswa.nama_siswa}</p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{siswa.nis} · {siswa.nisn || 'NISN -'}</p>
                <StatusBadge status={siswa.status} />
              </div>
            </div>

            {/* Quick Action Persuratan */}
            <div className="flex items-center justify-between mb-4 p-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-xl">
              <div>
                <p className="text-[11px] font-bold text-indigo-950 dark:text-indigo-200">Layanan Persuratan Siswa</p>
                <p className="text-[10px] text-indigo-600 dark:text-indigo-400">Siswa Aktif, SKKB, & Rekomendasi</p>
              </div>
              <button
                onClick={onTerbitkanSurat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-sm transition-colors"
              >
                <FileText size={12} />
                Terbitkan Surat
              </button>
            </div>

            {/* Identitas Pribadi */}
            <SectionTitle icon={User} label="Identitas Pribadi" />
            <InfoRow label="Tempat, Tgl Lahir" value={[siswa.tempat_lahir, formatDate(siswa.tanggal_lahir)].filter(Boolean).join(', ')} />
            <InfoRow label="Jenis Kelamin" value={genderLabel(siswa.gender || siswa.jenis_kelamin)} />
            <InfoRow label="Agama" value={siswa.agama} />
            <InfoRow label="Kewarganegaraan" value={siswa.kewarganegaraan} />
            <InfoRow label="Anak ke-" value={siswa.anak_ke} />
            <InfoRow label="No. Akta Lahir" value={siswa.no_akta_lahir} />
            <InfoRow label="No. Ijazah SMP" value={siswa.no_ijazah_smp} />
            <InfoRow label="Asal Sekolah" value={siswa.sekolah_asal} />

            {/* Kontak & Alamat */}
            <SectionTitle icon={MapPin} label="Alamat & Kontak" />
            <InfoRow label="Alamat" value={[siswa.alamat_jalan || siswa.alamat, siswa.rt ? `RT ${siswa.rt}` : '', siswa.rw ? `RW ${siswa.rw}` : ''].filter(Boolean).join(' ')} />
            <InfoRow label="Kelurahan/Kec" value={[siswa.kelurahan, siswa.kecamatan].filter(Boolean).join(', ')} />
            <InfoRow label="Kota/Kab" value={[siswa.kota || siswa.kabupaten, siswa.kode_pos].filter(Boolean).join(' ')} />
            <InfoRow label="No. HP" value={siswa.no_hp} />
            <InfoRow label="Email" value={siswa.email} />

            {/* Data Fisik */}
            <SectionTitle icon={Heart} label="Data Fisik" />
            <InfoRow label="Tinggi Badan" value={siswa.tinggi_badan ? `${siswa.tinggi_badan} cm` : null} />
            <InfoRow label="Berat Badan" value={siswa.berat_badan ? `${siswa.berat_badan} kg` : null} />
            <InfoRow label="Golongan Darah" value={siswa.golongan_darah} />

            {/* Data Masuk */}
            <SectionTitle icon={Calendar} label="Data Masuk / Keluar" />
            <InfoRow label="Tanggal Masuk" value={formatDate(siswa.tanggal_masuk)} />
            <InfoRow label="Kelas Awal" value={akademikList[0]?.kelas?.nama_kelas || akademikList[0]?.Kelas?.nama_kelas} />
            <InfoRow label="Tanggal Keluar" value={formatDate(siswa.tanggal_keluar)} />
            <InfoRow label="Alasan Keluar" value={siswa.alasan_keluar} />

            {/* Orang Tua */}
            {(siswa.OrangTuaSiswa || []).length > 0 && (
              <>
                <SectionTitle icon={User} label="Orang Tua / Wali" />
                {(siswa.OrangTuaSiswa as any[]).map((ots: any, i: number) => {
                  const ot = ots?.OrangTua || ots;
                  return (
                    <div key={i} className="mb-2 pl-2 border-l-2 border-indigo-200 dark:border-indigo-800">
                      <InfoRow label={`Nama (${ot?.hubungan || 'Wali'})`} value={ot?.nama} />
                      <InfoRow label="No. HP" value={ot?.no_hp} />
                      <InfoRow label="Pekerjaan" value={ot?.pekerjaan} />
                    </div>
                  );
                })}
              </>
            )}

            {/* Riwayat Kelas */}
            {akademikList.length > 0 && (
              <>
                <SectionTitle icon={GraduationCap} label="Riwayat Kelas & Nilai" />
                <div className="space-y-1">
                  {akademikList.map((ak: any, i: number) => {
                    const nilaiCount = Array.isArray(ak?.NilaiSiswa) ? ak.NilaiSiswa.length : 0;
                    const eskulCount = Array.isArray(ak?.NilaiEskul) ? ak.NilaiEskul.length : 0;
                    const abs = ak?.absensi_rekap;
                    return (
                      <div key={i} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 min-w-[110px] shrink-0">
                            {ak?.tahunPelajaran?.tahun || ak?.TahunPelajaran?.tahun || '-'} · {ak?.semester?.nama_semester || ak?.Semester?.nama_semester || '-'}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {ak?.kelas?.nama_kelas || ak?.Kelas?.nama_kelas || '-'}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {nilaiCount} Mapel{eskulCount ? ` · ${eskulCount} Eskul` : ''}{abs ? ` · S${abs.sakit}/I${abs.izin}/A${abs.alpa}` : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Prestasi */}
            {(() => {
              const prestasiList = Array.isArray(siswa.PrestasiSiswa) && siswa.PrestasiSiswa.length > 0
                ? siswa.PrestasiSiswa
                : akademikList.flatMap((ak: any) => ak?.PrestasiSiswa || []);
              if (!prestasiList.length) return null;
              return (
                <>
                  <SectionTitle icon={Award} label="Prestasi Siswa" />
                  {prestasiList.slice(0, 5).map((p: any, i: number) => (
                    <InfoRow
                      key={i}
                      label={String(p?.tahun || (p?.tanggal ? new Date(p.tanggal).getFullYear() : `Prestasi ${i + 1}`))}
                      value={`${p?.nama_kegiatan || p?.nama_prestasi || '-'}${p?.tingkat ? ` (${p.tingkat})` : ''}`}
                    />
                  ))}
                </>
              );
            })()}

            {/* PKL */}
            {(() => {
              const pklList = Array.isArray(siswa.SiswaPkl) && siswa.SiswaPkl.length > 0 ? siswa.SiswaPkl
                : (!Array.isArray(siswa.SiswaPkl) && siswa.SiswaPkl) ? [siswa.SiswaPkl]
                : akademikList.flatMap((ak: any) => Array.isArray(ak?.SiswaPkl) ? ak.SiswaPkl : ak?.SiswaPkl ? [ak.SiswaPkl] : []);
              if (!pklList.length) return null;
              return (
                <>
                  <SectionTitle icon={Briefcase} label="PKL" />
                  {pklList.map((pkl: any, i: number) => (
                    <div key={i} className="mb-2">
                      <InfoRow label="Nama DUDI" value={pkl?.nama_mitra || pkl?.Mitra?.nama || pkl?.nama_dudi} />
                      <InfoRow label="Bidang" value={pkl?.bidang_keahlian} />
                      <InfoRow label="Nilai PKL" value={pkl?.nilai_pkl ?? pkl?.nilai_akhir_pkl} />
                    </div>
                  ))}
                </>
              );
            })()}

            {/* UKK */}
            {(() => {
              const ukkList = Array.isArray(siswa.SertifikatUkk) && siswa.SertifikatUkk.length > 0
                ? siswa.SertifikatUkk
                : akademikList.flatMap((ak: any) => ak?.SertifikatUkk || []);
              if (!ukkList.length) return null;
              return (
                <>
                  <SectionTitle icon={Award} label="Uji Kompetensi Keahlian (UKK)" />
                  {ukkList.map((u: any, i: number) => (
                    <div key={i} className="mb-2">
                      <InfoRow label="No. Sertifikat" value={u?.no_sertifikat || u?.nomor_sertifikat} />
                      <InfoRow label="Nilai / Predikat" value={`${u?.nilai_ukk ?? u?.nilai_praktik ?? '-'} (${u?.predikat || '-'})`} />
                    </div>
                  ))}
                </>
              );
            })()}

            {/* Kelulusan */}
            {(() => {
              const kel = (Array.isArray(siswa.KelulusanSiswa) && siswa.KelulusanSiswa.length > 0 ? siswa.KelulusanSiswa[0] : null)
                || (!Array.isArray(siswa.KelulusanSiswa) && siswa.KelulusanSiswa)
                || akademikList.flatMap((ak: any) => ak?.KelulusanSiswa || [])[0];
              if (!kel) return null;
              return (
                <>
                  <SectionTitle icon={Award} label="Kelulusan / SKL" />
                  <InfoRow label="Nomor SKL" value={kel.nomor_skl} />
                  <InfoRow label="Status" value={kel.status_kelulusan} />
                  <InfoRow label="Tanggal Lulus" value={formatDate(kel.tanggal_lulus)} />
                </>
              );
            })()}

            {/* Tracer Study */}
            {(() => {
              const tr = Array.isArray(siswa.HubinTracerStudy) ? siswa.HubinTracerStudy[0] : siswa.HubinTracerStudy;
              if (!tr) return null;
              const instansi = tr.nama_instansi || tr.perusahaan_nama || tr.universitas_nama || tr.usaha_nama;
              const jurusanPos = tr.jurusan || tr.divisi || tr.posisi || tr.program_studi || tr.usaha_bidang;
              return (
                <>
                  <SectionTitle icon={Phone} label="Tracer Study / Alumni" />
                  <InfoRow label="Status Alumni" value={tr.status_alumni} />
                  <InfoRow label="Instansi" value={instansi} />
                  <InfoRow label="Jurusan/Divisi" value={jurusanPos} />
                </>
              );
            })()}

            <div className="h-8" />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main View ────────────────────────────────────────────────────────────────

export const BukuIndukView: React.FC<UniversalBukuIndukViewProps> = React.memo(({
  jurusanId,
  kelasId: propKelasId,
  tahunPelajaranId: propTpId,
  readOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('induk');
  const [selectedSiswaId, setSelectedSiswaId] = useState<string | null>(null);
  const [printSiswaId, setPrintSiswaId] = useState<string | null>(null);
  const [suratSiswaId, setSuratSiswaId] = useState<string | null>(null);
  const [showKlapperPrint, setShowKlapperPrint] = useState(false);
  const [page, setPage] = useState(1);
  const [indukLimit, setIndukLimit] = useState(15);
  const [klapperPage, setKlapperPage] = useState(1);
  const [klapperLimit, setKlapperLimit] = useState(20);
  const [selectedHuruf, setSelectedHuruf] = useState('');
  const [selectedAngkatan, setSelectedAngkatan] = useState('');

  const angkatanOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years: number[] = [];
    for (let y = currentYear + 1; y >= currentYear - 6; y--) {
      years.push(y);
    }
    return years;
  }, []);

  // AcademicFilter — disable kelas filter if kelasId is already scoped from outside
  const filter = useAcademicFilter({
    enableTp: true,
    enableTingkat: true,
    enableKelas: !propKelasId,
    enableSearch: true,
    enableStatusSiswa: true,
    enableGender: true,
    allowAllKelas: true,
    jurusanId,
    onFilterChange: () => {
      setPage(1);
      setKlapperPage(1);
    },
  });

  const effectiveTpId = propTpId || filter.values.tahunPelajaranId;
  const effectiveKelasId = propKelasId || filter.values.kelasId;
  const effectiveTingkat = filter.values.tingkat;
  const effectiveGender = filter.values.gender;
  const effectiveStatus = filter.values.statusSiswa;
  const effectiveSearch = filter.debouncedSearchQuery;

  // Untuk status arsip permanen (Lulus/Mutasi/Keluar/Nonaktif), cari lintas seluruh Tahun Pelajaran
  const isArchiveStatus = [
    'LULUS',
    'ALUMNI',
    'PINDAH',
    'MUTASI',
    'KELUAR',
    'DROP_OUT',
    'MENINGGAL',
    'TIDAK_AKTIF',
    'NONAKTIF',
  ].includes((effectiveStatus || '').toUpperCase());
  const queryTpId = isArchiveStatus ? undefined : (effectiveTpId || undefined);

  // ── Query: Buku Induk List ──
  const { data: indukData, isLoading: isLoadingInduk } = useQuery({
    queryKey: bukuIndukQueryKeys.list({
      tpId: queryTpId,
      kelasId: effectiveKelasId,
      tingkat: effectiveTingkat,
      gender: effectiveGender,
      search: effectiveSearch,
      status: effectiveStatus,
      angkatan: selectedAngkatan,
      jurusanId,
      page,
      limit: indukLimit,
    }),
    queryFn: () =>
      bukuIndukApi.getList({
        tahun_pelajaran_id: queryTpId,
        kelas_id: effectiveKelasId || undefined,
        tingkat: effectiveTingkat ? String(effectiveTingkat) : undefined,
        gender: effectiveGender || undefined,
        jurusan_id: jurusanId || undefined,
        angkatan: selectedAngkatan || undefined,
        search: effectiveSearch || undefined,
        status: effectiveStatus || undefined,
        page,
        limit: indukLimit,
      }),
    enabled: activeTab === 'induk',
    staleTime: 3 * 60 * 1000,
  });

  // ── Query: Buku Klapper ──
  const { data: klapperData, isLoading: isLoadingKlapper } = useQuery({
    queryKey: bukuIndukQueryKeys.klapper({
      tpId: queryTpId,
      kelasId: effectiveKelasId,
      tingkat: effectiveTingkat,
      gender: effectiveGender,
      huruf: selectedHuruf,
      search: effectiveSearch,
      status: effectiveStatus,
      angkatan: selectedAngkatan,
      jurusanId,
      page: klapperPage,
      limit: klapperLimit,
    }),
    queryFn: () =>
      bukuIndukApi.getKlapper({
        tahun_pelajaran_id: queryTpId,
        kelas_id: effectiveKelasId || undefined,
        tingkat: effectiveTingkat ? String(effectiveTingkat) : undefined,
        gender: effectiveGender || undefined,
        jurusan_id: jurusanId || undefined,
        huruf: selectedHuruf || undefined,
        search: effectiveSearch || undefined,
        status: effectiveStatus || undefined,
        angkatan: selectedAngkatan || undefined,
        page: klapperPage,
        limit: klapperLimit,
      }),
    enabled: activeTab === 'klapper',
    staleTime: 3 * 60 * 1000,
  });

  const { data: klapperPrintRes, isLoading: isLoadingKlapperPrint } = useQuery({
    queryKey: bukuIndukQueryKeys.klapper({
      tpId: queryTpId,
      kelasId: effectiveKelasId,
      tingkat: effectiveTingkat,
      gender: effectiveGender,
      huruf: selectedHuruf,
      search: effectiveSearch,
      status: effectiveStatus,
      angkatan: selectedAngkatan,
      jurusanId,
      mode: 'print-all',
    }),
    queryFn: () =>
      bukuIndukApi.getKlapper({
        tahun_pelajaran_id: queryTpId,
        kelas_id: effectiveKelasId || undefined,
        tingkat: effectiveTingkat ? String(effectiveTingkat) : undefined,
        gender: effectiveGender || undefined,
        jurusan_id: jurusanId || undefined,
        huruf: selectedHuruf || undefined,
        search: effectiveSearch || undefined,
        status: effectiveStatus || undefined,
        angkatan: selectedAngkatan || undefined,
        all: true,
      }),
    enabled: showKlapperPrint,
    staleTime: 2 * 60 * 1000,
  });

  const indukList = indukData?.data ?? [];
  const indukPagination = indukData?.pagination;
  const klapperList = klapperData?.data ?? [];
  const klapperPagination = klapperData?.pagination;
  const fullKlapperPrintList = klapperPrintRes?.data ?? klapperList;

  const handleDetail = useCallback((id: string) => {
    setSelectedSiswaId(id);
  }, []);

  const handlePrint = useCallback((id: string) => {
    setPrintSiswaId(id);
  }, []);

  // ── Tab switch resets page ──
  const handleTabSwitch = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    setPage(1);
    setKlapperPage(1);
  }, []);

  // ── Huruf filter handler ──
  const handleHurufSelect = useCallback((huruf: string) => {
    setSelectedHuruf((prev) => (prev === huruf ? '' : huruf));
    setKlapperPage(1);
  }, []);

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Filter Toolbar */}
      <AcademicFilterToolbar {...filter.toolbarProps} />

      {/* Tabs, Total Counter, Angkatan & Cetak Massal */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
            <button
              onClick={() => handleTabSwitch('induk')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'induk'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <BookOpen size={15} />
              Buku Induk
            </button>
            <button
              onClick={() => handleTabSwitch('klapper')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'klapper'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <BookMarked size={15} />
              Buku Klapper
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60">
            Total:{' '}
            {(activeTab === 'induk' ? indukPagination?.total : klapperPagination?.total)?.toLocaleString('id-ID') ?? 0}{' '}
            Siswa
            {effectiveStatus ? ` (${effectiveStatus})` : ''}
          </span>
        </div>

        {/* Angkatan Filter (SearchableSelect) & Cetak Massal */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <div className="w-44">
            <SearchableSelect
              value={selectedAngkatan}
              onValueChange={(val) => {
                setSelectedAngkatan(val);
                setPage(1);
                setKlapperPage(1);
              }}
              options={[
                { value: '', label: 'Semua Angkatan' },
                ...angkatanOptions.map((yr) => ({ value: String(yr), label: `Angkatan ${yr}` })),
              ]}
              placeholder="Semua Angkatan"
              searchPlaceholder="Cari angkatan..."
              triggerClassName="h-9 text-xs rounded-xl bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowKlapperPrint(true)}
            disabled={(activeTab === 'induk' ? indukPagination?.total : klapperPagination?.total) === 0}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            title="Cetak massal seluruh daftar siswa hasil filter aktif (format Buku Klapper / Register Induk)"
          >
            <Printer size={14} />
            Cetak Massal ({(activeTab === 'induk' ? indukPagination?.total : klapperPagination?.total) ?? 0})
          </button>
        </div>
      </div>

      {activeTab === 'klapper' && (
        <div className="flex flex-wrap gap-1 items-center">
          {ALPHABET.map((letter) => (
            <button
              key={letter}
              onClick={() => handleHurufSelect(letter)}
              className={`w-8 h-8 rounded-lg text-xs font-black transition-all ${
                selectedHuruf === letter
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {letter}
            </button>
          ))}
          {selectedHuruf && (
            <button
              onClick={() => { setSelectedHuruf(''); setKlapperPage(1); }}
              className="px-3 h-8 rounded-lg text-xs font-black bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors"
            >
              Reset
            </button>
          )}
          {/* Cetak Klapper */}
          <button
            onClick={() => setShowKlapperPrint(true)}
            className="ml-auto flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-black bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 dark:hover:bg-emerald-900/50 transition-colors"
          >
            <Printer size={13} />
            Cetak Klapper
          </button>
        </div>
      )}

      {/* Detail Panel 360° */}
      {selectedSiswaId && (
        <DetailPanel360
          siswaId={selectedSiswaId}
          onClose={() => setSelectedSiswaId(null)}
          onPrint={() => { setPrintSiswaId(selectedSiswaId); }}
          onTerbitkanSurat={() => { setSuratSiswaId(selectedSiswaId); }}
        />
      )}

      {/* Table */}
      <SectionCard fullWidth noPadding className="w-full min-w-0 overflow-hidden">
        {activeTab === 'induk' ? (
          <>
            <BukuIndukTable
              data={indukList}
              isLoading={isLoadingInduk}
              onDetail={handleDetail}
              onPrint={handlePrint}
            />
            {indukPagination && indukPagination.total > 0 && (
              <Pagination
                page={page}
                totalPages={indukPagination.totalPages}
                total={indukPagination.total}
                limit={indukLimit}
                limitOptions={[15, 25, 50, 100]}
                onPageChange={setPage}
                onLimitChange={(newLimit) => {
                  setIndukLimit(newLimit);
                  setPage(1);
                }}
              />
            )}
          </>
        ) : (
          <>
            <KlapperTable
              data={klapperList}
              isLoading={isLoadingKlapper}
              selectedHuruf={selectedHuruf}
              onDetail={handleDetail}
              onPrint={handlePrint}
            />
            {klapperPagination && klapperPagination.total > 0 && (
              <Pagination
                page={klapperPage}
                totalPages={klapperPagination.totalPages}
                total={klapperPagination.total}
                limit={klapperLimit}
                limitOptions={[20, 50, 100]}
                onPageChange={setKlapperPage}
                onLimitChange={(newLimit) => {
                  setKlapperLimit(newLimit);
                  setKlapperPage(1);
                }}
              />
            )}
          </>
        )}
      </SectionCard>

      {/* Buku Induk Print Modal */}
      {printSiswaId && (
        <BukuIndukPrintModal
          isOpen={Boolean(printSiswaId)}
          onClose={() => setPrintSiswaId(null)}
          siswaId={printSiswaId}
        />
      )}

      {/* Buku Klapper Print Modal */}
      <KlapperPrintModal
        isOpen={showKlapperPrint}
        onClose={() => setShowKlapperPrint(false)}
        klapperData={fullKlapperPrintList}
        isLoading={isLoadingKlapperPrint}
        huruf={selectedHuruf || undefined}
        tahunPelajaran={filter.activeTpYear?.tahun}
      />

      {/* Surat Keterangan Modal */}
      {suratSiswaId && (
        <SuratKeteranganModal
          isOpen={Boolean(suratSiswaId)}
          onClose={() => setSuratSiswaId(null)}
          siswaId={suratSiswaId}
        />
      )}
    </div>
  );
});

BukuIndukView.displayName = 'BukuIndukView';
