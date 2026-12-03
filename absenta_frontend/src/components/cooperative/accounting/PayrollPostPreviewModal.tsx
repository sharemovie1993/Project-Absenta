import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Search, Users, Wallet, CreditCard, Calculator } from 'lucide-react';
import Modal from '../../ui/Modal';
import Button from '../../ui/Button';
import type { PayrollItem } from './types';
import { normalizeCoopMemberType } from '../../../hooks/useAllowedMemberTypes';

export interface PayrollPostConfirmPayload {
  includedMemberNos: string[];
  includedCategoryCodes: string[];
  includeLoans: boolean;
}

interface PayrollPostPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  monthLabel: string;
  year: number;
  payrollData: PayrollItem[];
  savingCategories: Array<{ code: string; name: string }>;
  initialVisibleColumns: Record<string, boolean>;
  hasLoans: boolean;
  initialShowLoans: boolean;
  postingLoading: boolean;
  onConfirmPost: (payload: PayrollPostConfirmPayload) => Promise<void> | void;
}

const fmtRp = (val: number) => `Rp ${Math.round(val).toLocaleString('id-ID')}`;

export const PayrollPostPreviewModal: React.FC<PayrollPostPreviewModalProps> = React.memo(({
  isOpen,
  onClose,
  monthLabel,
  year,
  payrollData,
  savingCategories,
  initialVisibleColumns,
  hasLoans,
  initialShowLoans,
  postingLoading,
  onConfirmPost,
}) => {
  const [selectedCategories, setSelectedCategories] = useState<Record<string, boolean>>({});
  const [includeLoans, setIncludeLoans] = useState<boolean>(true);
  const [selectedMemberNos, setSelectedMemberNos] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Hitung total potongan seorang anggota sesuai komponen yang dicentang
  const computeMemberTotal = (
    item: PayrollItem,
    catsMap: Record<string, boolean>,
    withLoans: boolean
  ) => {
    let savingsSum = 0;
    (savingCategories || []).forEach((cat) => {
      if (catsMap[cat.code]) {
        savingsSum += Number(item.savings?.[cat.code] || 0);
      }
    });
    const loanSum = withLoans
      ? Number(item.loan?.pokok || 0) + Number(item.loan?.jasa || 0)
      : 0;
    return { savingsSum, loanSum, total: savingsSum + loanSum };
  };

  // Inisialisasi state setiap kali modal dibuka:
  // - Komponen mengikuti checkbox halaman utama
  // - Default hanya mencentang Guru & Staf (TEACHER) yang memiliki potongan > 0
  // - Siswa & Anggota Umum otomatis dilewati (tidak dicentang), namun tetap bisa dicentang manual bila perlu
  useEffect(() => {
    if (!isOpen) return;
    const initCats: Record<string, boolean> = {};
    (savingCategories || []).forEach((cat) => {
      initCats[cat.code] = initialVisibleColumns[cat.code] !== false;
    });
    const initLoans = hasLoans && initialShowLoans;
    setSelectedCategories(initCats);
    setIncludeLoans(initLoans);
    setSearchQuery('');

    const defaultSelected = new Set<string>();
    (payrollData || []).forEach((item) => {
      const normType = normalizeCoopMemberType(item.memberType);
      const { total } = computeMemberTotal(item, initCats, initLoans);
      if (normType === 'TEACHER' && total > 0) {
        defaultSelected.add(item.memberNo);
      }
    });
    setSelectedMemberNos(defaultSelected);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const activeCategoryList = useMemo(
    () => (savingCategories || []).filter((c) => selectedCategories[c.code]),
    [savingCategories, selectedCategories]
  );

  // Hitung ringkasan preview secara real-time
  const summary = useMemo(() => {
    const byCategory: Record<string, number> = {};
    (savingCategories || []).forEach((c) => {
      byCategory[c.code] = 0;
    });
    let totalSavings = 0;
    let totalLoanPokok = 0;
    let totalLoanJasa = 0;
    let selectedWithAmountCount = 0;
    let teacherCount = 0;
    let nonTeacherSkippedCount = 0;

    (payrollData || []).forEach((item) => {
      const normType = normalizeCoopMemberType(item.memberType);
      if (normType === 'TEACHER') teacherCount += 1;

      const isChecked = selectedMemberNos.has(item.memberNo);
      if (!isChecked) {
        if (normType !== 'TEACHER') nonTeacherSkippedCount += 1;
        return;
      }

      let rowSum = 0;
      (savingCategories || []).forEach((cat) => {
        if (selectedCategories[cat.code]) {
          const val = Number(item.savings?.[cat.code] || 0);
          byCategory[cat.code] += val;
          totalSavings += val;
          rowSum += val;
        }
      });

      if (includeLoans) {
        const p = Number(item.loan?.pokok || 0);
        const j = Number(item.loan?.jasa || 0);
        totalLoanPokok += p;
        totalLoanJasa += j;
        rowSum += p + j;
      }

      if (rowSum > 0) selectedWithAmountCount += 1;
    });

    const totalLoans = totalLoanPokok + totalLoanJasa;
    const grandTotal = totalSavings + totalLoans;

    return {
      byCategory,
      totalSavings,
      totalLoanPokok,
      totalLoanJasa,
      totalLoans,
      grandTotal,
      selectedCount: selectedMemberNos.size,
      selectedWithAmountCount,
      teacherCount,
      nonTeacherSkippedCount,
    };
  }, [payrollData, savingCategories, selectedCategories, includeLoans, selectedMemberNos]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (payrollData || []).filter((item) => {
      if (!q) return true;
      return (
        (item.name || '').toLowerCase().includes(q) ||
        (item.memberNo || '').toLowerCase().includes(q)
      );
    });
  }, [payrollData, searchQuery]);

  const toggleMember = (memberNo: string) => {
    setSelectedMemberNos((prev) => {
      const next = new Set(prev);
      if (next.has(memberNo)) next.delete(memberNo);
      else next.add(memberNo);
      return next;
    });
  };

  const selectTeachersOnly = () => {
    const next = new Set<string>();
    (payrollData || []).forEach((item) => {
      const normType = normalizeCoopMemberType(item.memberType);
      const { total } = computeMemberTotal(item, selectedCategories, includeLoans);
      if (normType === 'TEACHER' && total > 0) {
        next.add(item.memberNo);
      }
    });
    setSelectedMemberNos(next);
  };

  const selectAllWithAmount = () => {
    const next = new Set<string>();
    (payrollData || []).forEach((item) => {
      const { total } = computeMemberTotal(item, selectedCategories, includeLoans);
      if (total > 0) next.add(item.memberNo);
    });
    setSelectedMemberNos(next);
  };

  const clearSelection = () => {
    setSelectedMemberNos(new Set());
  };

  const handleConfirm = async () => {
    const includedCategoryCodes = activeCategoryList.map((c) => c.code);
    const includedMemberNos = Array.from(selectedMemberNos);
    await onConfirmPost({
      includedMemberNos,
      includedCategoryCodes,
      includeLoans,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="4xl"
      title={`Pratinjau & Konfirmasi Posting Potongan Gaji — ${monthLabel} ${year}`}
    >
      <div className="space-y-4 text-slate-700 dark:text-slate-300">
        {/* 1. Ringkasan KPI Preview */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
              <Users size={12} className="text-indigo-500" />
              <span>Anggota Diposting</span>
            </div>
            <p className="text-lg font-black text-slate-900 dark:text-white mt-1 font-mono">
              {summary.selectedCount}
              <span className="text-xs font-semibold text-slate-400 ml-1">/ {payrollData.length}</span>
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {summary.nonTeacherSkippedCount > 0
                ? `${summary.nonTeacherSkippedCount} siswa/umum dilewati`
                : 'Default khusus Guru & Staf'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
              <Wallet size={12} className="text-sky-500" />
              <span>Total Simpanan</span>
            </div>
            <p className="text-lg font-black text-sky-700 dark:text-sky-400 mt-1 font-mono">
              {fmtRp(summary.totalSavings)}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {activeCategoryList.length > 0
                ? activeCategoryList.map((c) => `${c.name.replace(/^Simpanan\s+/i, '')}: ${fmtRp(summary.byCategory[c.code] || 0)}`).join(' • ')
                : 'Tidak ada simpanan dipilih'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
              <CreditCard size={12} className="text-rose-500" />
              <span>Angsuran Pinjaman</span>
            </div>
            <p className="text-lg font-black text-rose-700 dark:text-rose-400 mt-1 font-mono">
              {includeLoans ? fmtRp(summary.totalLoans) : 'Rp 0'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {includeLoans
                ? `Pokok ${fmtRp(summary.totalLoanPokok)} • Jasa ${fmtRp(summary.totalLoanJasa)}`
                : 'Tidak disertakan'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <Calculator size={12} />
              <span>Grand Total Jurnal</span>
            </div>
            <p className="text-lg font-black text-indigo-700 dark:text-indigo-300 mt-1 font-mono">
              {fmtRp(summary.grandTotal)}
            </p>
            <p className="text-[10px] text-indigo-600/80 dark:text-indigo-400/80 mt-0.5">
              Masuk Kas (1010) &amp; Buku Anggota
            </p>
          </div>
        </div>

        {/* 2. Pilihan Komponen Potongan */}
        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Komponen Diposting:
          </span>
          {(savingCategories || []).map((cat) => (
            <label key={cat.code} className="inline-flex items-center gap-1.5 cursor-pointer select-none font-bold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={!!selectedCategories[cat.code]}
                onChange={(e) =>
                  setSelectedCategories((prev) => ({ ...prev, [cat.code]: e.target.checked }))
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>{cat.name.replace(/^Simpanan\s+/i, '')}</span>
            </label>
          ))}
          {hasLoans && (
            <>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-bold text-rose-700 dark:text-rose-400">
                <input
                  type="checkbox"
                  checked={includeLoans}
                  onChange={(e) => setIncludeLoans(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>Potongan Pinjaman</span>
              </label>
            </>
          )}
        </div>

        {/* 3. Daftar Anggota Selektif */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <div className="p-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1 max-w-xs">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama / no. anggota..."
                className="w-full h-8 pl-8 pr-3 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={selectTeachersOnly}
                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold transition-colors cursor-pointer"
              >
                Pilih Guru &amp; Staf
              </button>
              <button
                type="button"
                onClick={selectAllWithAmount}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-colors cursor-pointer"
              >
                Pilih Semua
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 text-slate-500 hover:text-rose-600 font-bold transition-colors cursor-pointer"
              >
                Kosongkan
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400 z-10">
                <tr>
                  <th className="py-2 px-3 w-9 text-center">Pilih</th>
                  <th className="py-2 px-2">Anggota</th>
                  <th className="py-2 px-2 text-right">Simpanan</th>
                  {includeLoans && <th className="py-2 px-2 text-right">Pinjaman</th>}
                  <th className="py-2 px-3 text-right">Total Potongan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={includeLoans ? 5 : 4} className="py-8 text-center text-slate-400 italic">
                      Tidak ada anggota yang cocok dengan pencarian.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((item) => {
                    const isChecked = selectedMemberNos.has(item.memberNo);
                    const normType = normalizeCoopMemberType(item.memberType);
                    const { savingsSum, loanSum, total } = computeMemberTotal(
                      item,
                      selectedCategories,
                      includeLoans
                    );
                    const typeBadge =
                      normType === 'TEACHER'
                        ? { label: 'GURU', cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' }
                        : normType === 'STUDENT'
                          ? { label: 'SISWA', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' }
                          : { label: 'UMUM', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' };

                    return (
                      <tr
                        key={item.memberNo}
                        onClick={() => toggleMember(item.memberNo)}
                        className={`cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-indigo-50/30 dark:bg-indigo-950/20 hover:bg-indigo-50/60'
                            : 'opacity-55 hover:opacity-90 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleMember(item.memberNo)}
                            aria-label={`Pilih ${item.name}`}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {item.name}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${typeBadge.cls}`}>
                              {typeBadge.label}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400">
                            No. {item.memberNo}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-slate-600 dark:text-slate-300">
                          {savingsSum > 0 ? fmtRp(savingsSum) : '-'}
                        </td>
                        {includeLoans && (
                          <td className="py-2 px-2 text-right font-mono text-rose-600 dark:text-rose-400">
                            {loanSum > 0 ? fmtRp(loanSum) : '-'}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-mono font-black text-slate-900 dark:text-white">
                          {total > 0 ? fmtRp(total) : 'Rp 0'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Catatan Keamanan */}
        <div className="flex items-start gap-2.5 p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
          <AlertCircle className="shrink-0 mt-0.5" size={15} />
          <div>
            Hanya <strong>{summary.selectedWithAmountCount} anggota terpilih</strong> (dengan total <strong>{fmtRp(summary.grandTotal)}</strong>) dan komponen yang dicentang di atas yang akan diposting ke buku tabungan, angsuran pinjaman, dan Jurnal Umum periode <strong>{monthLabel} {year}</strong>. Jika ada kekeliruan, Anda tetap dapat membatalkannya lewat tombol <em>Batalkan Posting</em>.
          </div>
        </div>

        {/* 5. Footer Aksi */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button
            type="button"
            variant="toolbarOutline"
            size="toolbar"
            onClick={onClose}
            disabled={postingLoading}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="toolbarPrimary"
            size="toolbar"
            onClick={handleConfirm}
            isLoading={postingLoading}
            disabled={postingLoading || summary.selectedCount === 0 || summary.grandTotal <= 0}
            className="flex items-center gap-1.5"
          >
            <CheckCircle2 size={14} />
            <span>
              Posting Sekarang ({summary.selectedCount} Anggota • {fmtRp(summary.grandTotal)})
            </span>
          </Button>
        </div>
      </div>
    </Modal>
  );
});

PayrollPostPreviewModal.displayName = 'PayrollPostPreviewModal';
