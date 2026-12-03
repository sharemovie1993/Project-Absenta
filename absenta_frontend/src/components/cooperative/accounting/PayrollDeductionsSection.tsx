import React, { useState, useMemo } from 'react';
import { Printer, Download, CheckCircle2, Search, Info, ChevronDown, ChevronUp } from 'lucide-react';
import { SearchableSelect } from '../../ui/SearchableSelect';
import { PayrollDeductionsTable } from './PayrollDeductionsTable';
import { useAllowedMemberTypes } from '../../../hooks/useAllowedMemberTypes';
import type { PayrollItem } from './types';

const MEMBER_TYPE_FILTER_OPTIONS = [
  { label: 'Semua Tipe Anggota', value: 'ALL' },
  { label: 'Guru & Staf', value: 'TEACHER' },
  { label: 'Siswa', value: 'STUDENT' },
  { label: 'Anggota Umum', value: 'GENERAL' },
];

interface PayrollDeductionsSectionProps {
  selectedMonth: number;
  setSelectedMonth: (m: number) => void;
  selectedYear: number;
  setSelectedYear: (y: number) => void;
  monthOptions: Array<{ label: string; value: string }>;
  yearOptions: Array<{ label: string; value: string }>;
  handlePrintPayroll: (filteredData?: PayrollItem[], filterLabel?: string) => void;
  handleExportExcel: (filteredData?: PayrollItem[]) => void;
  isOperator: boolean;
  isPosted: boolean;
  setShowCancelConfirm: (v: boolean) => void;
  setShowPostConfirm: (v: boolean) => void;
  payrollData: PayrollItem[];
  savingCategories: Array<{ code: string; name: string }>;
  visibleColumns: Record<string, boolean>;
  setVisibleColumns: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  showLoans: boolean;
  setShowLoans: (v: boolean) => void;
  loading: boolean;
  payrollPage: number;
  payrollLimit: number;
  setPayrollPage: (p: number) => void;
  setPayrollLimit: (l: number) => void;
}

export const PayrollDeductionsSection: React.FC<PayrollDeductionsSectionProps> = React.memo(({
  selectedMonth,
  setSelectedMonth,
  selectedYear,
  setSelectedYear,
  monthOptions,
  yearOptions,
  handlePrintPayroll,
  handleExportExcel,
  isOperator,
  isPosted,
  setShowCancelConfirm,
  setShowPostConfirm,
  payrollData,
  savingCategories,
  visibleColumns,
  setVisibleColumns,
  showLoans,
  setShowLoans,
  loading,
  payrollPage,
  payrollLimit,
  setPayrollPage,
  setPayrollLimit
}) => {
  const { allowTeacher, allowStudent, allowGeneral } = useAllowedMemberTypes();
  const [memberTypeFilter, setMemberTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showGuide, setShowGuide] = useState<boolean>(() => {
    try {
      return localStorage.getItem('coop_payroll_guide_collapsed') !== 'true';
    } catch {
      return true;
    }
  });

  const toggleGuide = () => {
    setShowGuide((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('coop_payroll_guide_collapsed', String(!next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const allowedMemberTypeOptions = useMemo(() => {
    const opts: Array<{ label: string; value: string }> = [];
    const activeCount = [allowTeacher, allowStudent, allowGeneral].filter(Boolean).length;
    if (activeCount > 1) opts.push({ label: 'Semua Tipe Anggota', value: 'ALL' });
    if (allowTeacher) opts.push({ label: 'Guru & Staf', value: 'TEACHER' });
    if (allowStudent) opts.push({ label: 'Siswa', value: 'STUDENT' });
    if (allowGeneral) opts.push({ label: 'Anggota Umum', value: 'GENERAL' });
    return opts;
  }, [allowTeacher, allowStudent, allowGeneral]);

  const filteredPayrollData = useMemo(() => {
    return (payrollData || []).filter((item) => {
      if (memberTypeFilter !== 'ALL') {
        const rawType = (item.memberType || 'TEACHER').toUpperCase();
        if (memberTypeFilter === 'TEACHER') {
          if (rawType !== 'TEACHER' && rawType !== 'STAFF' && rawType !== 'GURU') return false;
        } else if (memberTypeFilter === 'STUDENT') {
          if (rawType !== 'STUDENT' && rawType !== 'SISWA') return false;
        } else if (memberTypeFilter === 'GENERAL') {
          if (rawType !== 'GENERAL' && rawType !== 'EXTERNAL' && rawType !== 'UMUM') return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (item.name || '').toLowerCase().includes(q);
        const matchNo = (item.memberNo || '').toLowerCase().includes(q);
        if (!matchName && !matchNo) return false;
      }
      return true;
    });
  }, [payrollData, memberTypeFilter, searchQuery]);

  return (
    <div className="space-y-4 p-4">
      {/* Banner Panduan Alur 2-Tahap Potongan Gaji */}
      <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 overflow-hidden">
        <button
          type="button"
          onClick={toggleGuide}
          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-indigo-50/80 dark:hover:bg-indigo-950/30 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Info size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="text-xs font-extrabold text-indigo-950 dark:text-indigo-200 truncate">
              Alur Kerja Potongan Gaji (2 Tahap)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${
                isPosted
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {isPosted ? 'Sudah Diposting' : 'Belum Diposting'}
            </span>
          </div>
          <span className="text-indigo-500 dark:text-indigo-400 shrink-0">
            {showGuide ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {showGuide && (
          <div className="px-4 pb-3.5 pt-1 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px] leading-relaxed border-t border-indigo-200/50 dark:border-indigo-900/40">
            <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-indigo-100 dark:border-indigo-900/50">
              <p className="font-black text-indigo-700 dark:text-indigo-300 mb-0.5">
                1. Sebelum Gajian — Rekap untuk Bendahara Sekolah
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Susun &amp; saring daftar tagihan bulan ini, lalu klik <strong>Cetak Laporan</strong> atau <strong>Ekspor Excel</strong> untuk diserahkan ke Bendahara Sekolah. Selama belum diposting, data tabungan &amp; jurnal belum berubah.
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-emerald-100 dark:border-emerald-900/50">
              <p className="font-black text-emerald-700 dark:text-emerald-300 mb-0.5">
                2. Setelah Dana Cair — Posting Transaksi Massal
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Begitu dana potongan gaji diterima koperasi, klik <strong>Posting Potongan Gaji</strong> untuk memilih anggota secara selektif serta membukukan simpanan, angsuran pinjaman, dan Jurnal Umum sekaligus.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Filters and Actions Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 p-5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full xl:w-auto flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Bulan:</span>
            <div className="flex-1 min-w-0">
              <SearchableSelect
                id="select_month"
                aria-label="Pilih Bulan Rekap Gaji"
                value={String(selectedMonth)}
                onValueChange={(val) => setSelectedMonth(parseInt(val))}
                options={monthOptions}
                placeholder="Pilih Bulan..."
              />
            </div>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Tahun:</span>
            <div className="flex-1 min-w-0">
              <SearchableSelect
                id="select_year"
                aria-label="Pilih Tahun Rekap Gaji"
                value={String(selectedYear)}
                onValueChange={(val) => setSelectedYear(parseInt(val))}
                options={yearOptions}
                placeholder="Pilih Tahun..."
              />
            </div>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Tipe:</span>
            <div className="flex-1 min-w-0">
              <SearchableSelect
                id="select_payroll_member_type"
                aria-label="Filter Tipe Anggota"
                value={memberTypeFilter}
                onValueChange={(val) => {
                  setMemberTypeFilter(val || 'ALL');
                  setPayrollPage(1);
                }}
                options={allowedMemberTypeOptions}
                placeholder="Semua Tipe Anggota"
              />
            </div>
          </div>
          <div className="relative min-w-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPayrollPage(1);
              }}
              placeholder="Cari nama / no. anggota..."
              aria-label="Cari anggota potongan gaji"
              className="w-full h-9 pl-9 pr-3 text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto shrink-0">
          <button
            type="button"
            aria-label="Cetak Laporan Gaji"
            onClick={() => {
              const parts: string[] = [];
              if (memberTypeFilter !== 'ALL') {
                const opt = MEMBER_TYPE_FILTER_OPTIONS.find((o) => o.value === memberTypeFilter);
                if (opt) parts.push(opt.label);
              }
              if (searchQuery.trim()) {
                parts.push(`Pencarian "${searchQuery.trim()}"`);
              }
              handlePrintPayroll(filteredPayrollData, parts.length > 0 ? parts.join(' • ') : undefined);
            }}
            className="flex-1 sm:flex-initial h-9 px-4 text-xs font-bold bg-white border border-slate-200 dark:border-slate-800 dark:bg-slate-950 text-indigo-600 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all rounded-xl shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer size={13} className="text-indigo-600" /> Cetak Laporan
          </button>
          <button
            type="button"
            aria-label="Ekspor Laporan Excel"
            onClick={() => handleExportExcel(filteredPayrollData)}
            className="flex-1 sm:flex-initial h-9 px-4 text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-all rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download size={13} /> Ekspor Excel
          </button>
          
          {isOperator && (
            isPosted ? (
              <div className="flex items-center gap-1.5">
                <span className="h-9 px-3 text-xs font-black bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50 rounded-xl flex items-center gap-1">
                  <CheckCircle2 size={13} /> Posted
                </span>
                <button
                  type="button"
                  aria-label="Batalkan Posting Gaji"
                  onClick={() => setShowCancelConfirm(true)}
                  className="h-9 px-3 text-xs font-bold bg-rose-50 dark:bg-rose-950/20 border border-rose-300 dark:border-rose-900/30 text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-950/40 transition-all rounded-xl shadow-sm flex items-center justify-center cursor-pointer"
                  title="Batalkan Posting Gaji"
                >
                  Batalkan
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Posting Potongan Gaji"
                onClick={() => setShowPostConfirm(true)}
                disabled={(payrollData?.length || 0) === 0}
                className="h-9 px-4 text-xs font-black bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white transition-all rounded-xl shadow-md flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 size={13} /> Posting Potongan Gaji
              </button>
            )
          )}
        </div>
      </div>

      {/* Dynamic Column Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-y-3 gap-x-6 bg-slate-50 dark:bg-slate-900/50 p-4 border border-slate-200 dark:border-slate-800 rounded-2xl">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Potongan Simpanan:</span>
          <div className="flex flex-wrap items-center gap-3">
            {savingCategories?.map(cat => (
              <label key={cat.code} className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input 
                  type="checkbox" 
                  aria-label={'Potongan ' + cat.name}
                  checked={!!visibleColumns[cat.code]} 
                  onChange={(e) => setVisibleColumns(prev => ({ ...prev, [cat.code]: e.target.checked }))}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-800 dark:bg-slate-950"
                />
                {cat.name.replace('Simpanan', '').trim()}
              </label>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-6">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input 
              type="checkbox" 
              aria-label="Tampilkan Kolom Pinjaman"
              checked={showLoans} 
              onChange={(e) => setShowLoans(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-800 dark:bg-slate-950"
            />
            Potongan Pinjaman
          </label>
        </div>
      </div>

      <PayrollDeductionsTable
        data={filteredPayrollData}
        visibleColumns={visibleColumns}
        savingCategories={savingCategories}
        showLoans={showLoans}
        isPosted={isPosted}
        loading={loading}
        pagination={{
          currentPage: payrollPage,
          totalPages: Math.ceil((filteredPayrollData?.length || 0) / payrollLimit) || 1,
          totalItems: filteredPayrollData?.length || 0,
          itemsPerPage: payrollLimit,
          onPageChange: setPayrollPage,
          onLimitChange: setPayrollLimit
        }}
      />
    </div>
  );
});
