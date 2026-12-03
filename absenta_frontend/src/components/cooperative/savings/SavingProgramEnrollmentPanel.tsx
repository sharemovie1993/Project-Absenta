import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  UserPlus,
  Search,
  Edit3,
  UserMinus,
  CheckCircle2,
  Loader2,
  Sparkles,
  Wallet,
  Calendar,
  Info,
  X,
} from 'lucide-react';
import api from '../../../lib/axiosInstance';
import toast from 'react-hot-toast';
import Button from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import useConfirm from '../../../hooks/useConfirm';
import type { SavingCategory } from './types';

interface EnrolledItem {
  memberId: string;
  memberNo: string;
  name: string;
  memberType: string;
  savingId: string;
  balance: number;
  monthlyCommitment: number;
  enrolledAt: string | null;
}

interface AvailableMemberItem {
  memberId: string;
  memberNo: string;
  name: string;
  memberType: string;
  balance: number;
}

interface EnrollmentResponse {
  category: {
    id: string;
    code: string;
    name: string;
    color?: string;
    isMandatory: boolean;
    defaultAmount: number;
  };
  summary: {
    enrolledCount: number;
    availableCount: number;
    totalMonthlyCommitment: number;
  };
  enrolled: EnrolledItem[];
  availableMembers: AvailableMemberItem[];
}

interface SavingProgramEnrollmentPanelProps {
  categories: SavingCategory[];
}

const formatRp = (val: number) => `Rp ${Math.round(val || 0).toLocaleString('id-ID')}`;

export const SavingProgramEnrollmentPanel: React.FC<SavingProgramEnrollmentPanelProps> = ({
  categories,
}) => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  // Fokuskan pada kategori aktif non-mandatori (SHR, Sukarela, dll; kecualikan POKOK 1x bayar)
  const programCategories = useMemo(() => {
    const active = (categories || []).filter((c) => c.isActive !== false && c.code !== 'POKOK');
    const nonMandatory = active.filter((c) => !c.isMandatory);
    return nonMandatory.length > 0 ? nonMandatory : active;
  }, [categories]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const activeCategoryId = useMemo(() => {
    if (selectedCategoryId && programCategories.some((c) => c.id === selectedCategoryId)) {
      return selectedCategoryId;
    }
    const shr = programCategories.find((c) => c.code === 'SHR');
    return shr?.id || programCategories[0]?.id || '';
  }, [selectedCategoryId, programCategories]);

  const [searchTerm, setSearchTerm] = useState('');
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [draftCommitments, setDraftCommitments] = useState<Record<string, string>>({});
  const [bulkPresetAmount, setBulkPresetAmount] = useState<string>('100000');

  // Edit single commitment modal
  const [editingItem, setEditingItem] = useState<EnrolledItem | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');

  const { data: enrollmentData, isLoading } = useQuery<EnrollmentResponse | null>({
    queryKey: ['coop-saving-program-enrollments', activeCategoryId],
    queryFn: async () => {
      if (!activeCategoryId) return null;
      const res = await api.get(`/cooperative/saving-categories/${activeCategoryId}/enrollments`);
      return res.data?.success ? (res.data.data as EnrollmentResponse) : null;
    },
    enabled: Boolean(activeCategoryId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['coop-saving-program-enrollments'] });
    queryClient.invalidateQueries({ queryKey: ['payroll-deductions'] });
    queryClient.invalidateQueries({ queryKey: ['cooperative-payroll'] });
    queryClient.invalidateQueries({ queryKey: ['koperasi-savings'] });
  };

  const upsertMutation = useMutation({
    mutationFn: async (enrollments: Array<{ memberId: string; monthlyCommitment: number }>) => {
      const res = await api.post(`/cooperative/saving-categories/${activeCategoryId}/enrollments`, {
        enrollments,
      });
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(res?.message || 'Peserta program berhasil disimpan');
      invalidateAll();
      setIsEnrollModalOpen(false);
      setDraftCommitments({});
      setEditingItem(null);
      setEditAmount('');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan pendaftaran peserta');
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (memberId: string) => {
      const res = await api.delete(
        `/cooperative/saving-categories/${activeCategoryId}/enrollments/${memberId}`
      );
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(res?.message || 'Keikutsertaan potongan rutin dihentikan');
      invalidateAll();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menghentikan keikutsertaan');
    },
  });

  const filteredEnrolled = useMemo(() => {
    const list = enrollmentData?.enrolled || [];
    if (!searchTerm.trim()) return list;
    const q = searchTerm.toLowerCase();
    return list.filter(
      (i) => i.name.toLowerCase().includes(q) || i.memberNo.toLowerCase().includes(q)
    );
  }, [enrollmentData?.enrolled, searchTerm]);

  const filteredAvailable = useMemo(() => {
    const list = enrollmentData?.availableMembers || [];
    if (!memberSearch.trim()) return list;
    const q = memberSearch.toLowerCase();
    return list.filter(
      (i) => i.name.toLowerCase().includes(q) || i.memberNo.toLowerCase().includes(q)
    );
  }, [enrollmentData?.availableMembers, memberSearch]);

  const selectedDraftEntries = useMemo(() => {
    return Object.entries(draftCommitments)
      .map(([memberId, raw]) => ({ memberId, monthlyCommitment: Number(raw) || 0 }))
      .filter((e) => e.monthlyCommitment > 0);
  }, [draftCommitments]);

  const handleToggleMemberDraft = (memberId: string) => {
    setDraftCommitments((prev) => {
      const next = { ...prev };
      if (next[memberId] !== undefined) {
        delete next[memberId];
      } else {
        const def =
          enrollmentData?.category?.defaultAmount && enrollmentData.category.defaultAmount > 0
            ? String(enrollmentData.category.defaultAmount)
            : bulkPresetAmount || '100000';
        next[memberId] = def;
      }
      return next;
    });
  };

  const handleApplyPresetToSelected = () => {
    const num = Number(bulkPresetAmount) || 0;
    if (num <= 0) {
      toast.error('Masukkan nominal komitmen lebih dari 0');
      return;
    }
    setDraftCommitments((prev) => {
      const next: Record<string, string> = {};
      Object.keys(prev).forEach((k) => {
        next[k] = String(num);
      });
      return next;
    });
  };

  const handleRemoveParticipant = async (item: EnrolledItem) => {
    const ok = await confirm({
      title: 'Hentikan Potongan Program?',
      description: `Anggota ${item.name} tidak akan lagi dipotong ${formatRp(item.monthlyCommitment)}/bulan pada tabel Potongan Gaji untuk ${enrollmentData?.category?.name}. Saldo yang sudah terkumpul (${formatRp(item.balance)}) tetap aman di rekening anggota.`,
      confirmText: 'Ya, Hentikan',
      cancelText: 'Batal',
      style: 'warning',
    });
    if (ok) {
      removeMutation.mutate(item.memberId);
    }
  };

  if (programCategories.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-center space-y-2">
        <Sparkles size={28} className="mx-auto text-amber-500" />
        <div className="text-sm font-bold text-slate-800 dark:text-white">
          Belum Ada Kategori Program Simpanan Aktif
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Aktifkan kategori simpanan non-mandatori (seperti <strong>SHR — Simpanan Hari Raya</strong>) di menu Pengaturan Koperasi terlebih dahulu.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Category Pills Selector */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles size={16} className="text-amber-500" />
              Pendaftaran Peserta Program Simpanan &amp; Potongan Gaji
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Daftarkan anggota yang mengikuti program simpanan non-flat (seperti SHR) beserta komitmen potongannya. Nominal otomatis tampil di tabel <strong>Rekap Potongan Gaji</strong>.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => {
              setDraftCommitments({});
              setMemberSearch('');
              setIsEnrollModalOpen(true);
            }}
            className="rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <UserPlus size={14} />
            Daftarkan Peserta
          </Button>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {programCategories.map((cat) => {
            const active = cat.id === activeCategoryId;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#ffffff' : cat.color || '#6366F1' }}
                />
                <span>{cat.name}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat.code}
                </span>
              </button>
            );
          })}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Users size={18} />
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Peserta Terdaftar
              </div>
              <div className="text-base font-black text-slate-900 dark:text-white">
                {enrollmentData?.summary?.enrolledCount ?? 0} Anggota
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Wallet size={18} />
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Total Potongan / Bulan
              </div>
              <div className="text-base font-black text-emerald-700 dark:text-emerald-300 font-mono">
                {formatRp(enrollmentData?.summary?.totalMonthlyCommitment ?? 0)}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 flex items-center gap-2.5">
            <Info size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="text-[11px] text-amber-900 dark:text-amber-200 leading-snug">
              Hanya anggota terdaftar di bawah ini yang masuk ke kolom{' '}
              <strong>{enrollmentData?.category?.name || 'Program'}</strong> pada Rekap Potongan Gaji.
            </div>
          </div>
        </div>
      </div>

      {/* 2. Enrolled Participants Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
        <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600" />
            Daftar Peserta Aktif {enrollmentData?.category?.name}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari nama atau no. anggota..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2 text-xs">
            <Loader2 size={22} className="animate-spin text-indigo-600" />
            <span>Memuat daftar peserta program...</span>
          </div>
        ) : filteredEnrolled.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <Users size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Belum ada peserta terdaftar untuk {enrollmentData?.category?.name}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik tombol <strong>Daftarkan Peserta</strong> untuk mendaftarkan anggota beserta nominal komitmen potongan gajinya.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Anggota</th>
                  <th className="py-2.5 px-3">Tgl Daftar</th>
                  <th className="py-2.5 px-3 text-right">Saldo Terkumpul</th>
                  <th className="py-2.5 px-3 text-right">Komitmen / Bulan</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredEnrolled.map((item, idx) => (
                  <tr
                    key={item.memberId}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px]">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{item.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {item.memberNo}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 text-[11px]">
                        <Calendar size={12} className="text-slate-400" />
                        {item.enrolledAt
                          ? new Date(item.enrolledAt).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '-'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 dark:text-slate-300">
                      {formatRp(item.balance)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-bold border border-emerald-200/80 dark:border-emerald-500/30">
                        {formatRp(item.monthlyCommitment)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setEditingItem(item);
                            setEditAmount(String(item.monthlyCommitment));
                          }}
                          className="h-7 px-2 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 size={12} />
                          Ubah
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={removeMutation.isPending}
                          onClick={() => handleRemoveParticipant(item)}
                          className="h-7 px-2 text-[11px] font-semibold rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserMinus size={12} />
                          Berhenti
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Pendaftaran Peserta Baru (Single / Massal) */}
      <Modal
        isOpen={isEnrollModalOpen}
        onClose={() => setIsEnrollModalOpen(false)}
        title={`Daftarkan Peserta — ${enrollmentData?.category?.name || 'Program Simpanan'}`}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Cari anggota yang belum terdaftar..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1000}
                step={5000}
                value={bulkPresetAmount}
                onChange={(e) => setBulkPresetAmount(e.target.value)}
                placeholder="Nominal default"
                className="w-32 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={selectedDraftEntries.length === 0}
                onClick={handleApplyPresetToSelected}
                className="rounded-xl text-xs whitespace-nowrap cursor-pointer"
              >
                Samakan Terpilih
              </Button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredAvailable.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Semua anggota aktif sudah terdaftar atau tidak ditemukan.
              </div>
            ) : (
              filteredAvailable.map((m) => {
                const isChecked = draftCommitments[m.memberId] !== undefined;
                return (
                  <div
                    key={m.memberId}
                    className={`p-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isChecked ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleMemberDraft(m.memberId)}
                        className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {m.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">{m.memberNo}</div>
                      </div>
                    </label>
                    {isChecked && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] text-slate-500">Rp</span>
                        <input
                          type="number"
                          min={1000}
                          step={5000}
                          value={draftCommitments[m.memberId]}
                          onChange={(e) =>
                            setDraftCommitments((prev) => ({ ...prev, [m.memberId]: e.target.value }))
                          }
                          className="w-32 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-indigo-300 dark:border-indigo-700 text-xs font-mono font-bold text-right text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Dipilih: <strong>{selectedDraftEntries.length} anggota</strong> • Total:{' '}
              <strong className="font-mono text-emerald-600">
                {formatRp(selectedDraftEntries.reduce((s, e) => s + e.monthlyCommitment, 0))}
              </strong>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEnrollModalOpen(false)}
                className="rounded-xl text-xs"
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={selectedDraftEntries.length === 0 || upsertMutation.isPending}
                onClick={() => upsertMutation.mutate(selectedDraftEntries)}
                className="rounded-xl text-xs font-bold"
              >
                {upsertMutation.isPending ? 'Menyimpan...' : `Simpan (${selectedDraftEntries.length})`}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal 2: Ubah Komitmen Nominal Peserta */}
      {editingItem && (
        <Modal
          isOpen={Boolean(editingItem)}
          onClose={() => setEditingItem(null)}
          title="Ubah Komitmen Potongan Bulanan"
          size="sm"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
              <div className="font-bold text-slate-900 dark:text-white">{editingItem.name}</div>
              <div className="text-slate-500 font-mono mt-0.5">
                {editingItem.memberNo} • {enrollmentData?.category?.name}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                Nominal Komitmen Baru per Bulan (Rp)
              </label>
              <input
                type="number"
                min={1000}
                step={5000}
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingItem(null)}
                className="rounded-xl text-xs"
              >
                <X size={13} className="mr-1" /> Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={upsertMutation.isPending || Number(editAmount) <= 0}
                onClick={() =>
                  upsertMutation.mutate([
                    { memberId: editingItem.memberId, monthlyCommitment: Number(editAmount) },
                  ])
                }
                className="rounded-xl text-xs font-bold"
              >
                {upsertMutation.isPending ? 'Menyimpan...' : 'Simpan Komitmen'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
