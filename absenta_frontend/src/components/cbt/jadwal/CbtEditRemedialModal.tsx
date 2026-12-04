import React, { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal, Button, Badge } from '@/components/ui';
import {
  Calendar,
  Clock,
  ShieldCheck,
  AlertCircle,
  Save,
  Sparkles,
  Users,
} from 'lucide-react';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import type { CbtJadwalUjian } from '@/types/cbt.types';
import {
  formatLocalDateTime,
  localDateTimeInputToISO,
  getTimezoneLabel,
} from '@/utils/attendance/time';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';

type RemedialScorePolicy = 'max_kktp' | 'murni' | 'highest';

interface CbtEditRemedialModalProps {
  isOpen: boolean;
  onClose: () => void;
  jadwal: CbtJadwalUjian | null;
  onSuccess?: () => void;
}

export const CbtEditRemedialModal: React.FC<CbtEditRemedialModalProps> = ({
  isOpen,
  onClose,
  jadwal,
  onSuccess,
}) => {
  const queryClient = useQueryClient();
  const tzLabel = getTimezoneLabel();

  const [namaSesi, setNamaSesi] = useState('');
  const [startDateInput, setStartDateInput] = useState('');
  const [endDateInput, setEndDateInput] = useState('');
  const [durasiMenit, setDurasiMenit] = useState<number>(60);
  const [toleransiMenit, setToleransiMenit] = useState<number>(0);
  const [scorePolicy, setScorePolicy] = useState<RemedialScorePolicy>('max_kktp');
  const [kktpThreshold, setKktpThreshold] = useState<number>(75);
  const [isTokenless, setIsTokenless] = useState<boolean>(true);

  useEffect(() => {
    if (isOpen && jadwal) {
      const sec = (jadwal.setting_keamanan as Record<string, any>) || {};
      setNamaSesi(jadwal.nama_sesi || '');
      setStartDateInput(
        jadwal.tanggal_mulai ? formatLocalDateTime(new Date(jadwal.tanggal_mulai)) : ''
      );
      setEndDateInput(
        jadwal.tanggal_selesai ? formatLocalDateTime(new Date(jadwal.tanggal_selesai)) : ''
      );
      setDurasiMenit(Number(jadwal.durasi_menit || 60));
      setToleransiMenit(Number(jadwal.toleransi_terlambat_menit ?? 0));
      setScorePolicy((sec.remedial_policy as RemedialScorePolicy) || 'max_kktp');
      setKktpThreshold(Number(sec.kktp_threshold ?? 75));
      setIsTokenless(
        Boolean(
          sec.tokenless ??
          sec.bypass_token ??
          (jadwal.token_ujian === 'TOKENLESS' || sec.is_remedial)
        )
      );
    }
  }, [isOpen, jadwal]);

  const startIso = startDateInput ? localDateTimeInputToISO(startDateInput) : '';
  const endIso = endDateInput ? localDateTimeInputToISO(endDateInput) : '';
  const isTimeInvalid =
    Boolean(startIso && endIso) && new Date(endIso).getTime() <= new Date(startIso).getTime();

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!jadwal) throw new Error('Sesi remedial tidak ditemukan');
      if (!namaSesi.trim()) throw new Error('Nama sesi wajib diisi');
      if (!startIso || !endIso) throw new Error('Tanggal mulai dan selesai wajib diisi');
      if (isTimeInvalid) {
        throw new Error('Waktu selesai harus lebih lambat dari waktu mulai');
      }
      if (!Number.isFinite(durasiMenit) || durasiMenit < 5) {
        throw new Error('Durasi pengerjaan minimal 5 menit');
      }

      return cbtApi.updateJadwal(jadwal.id, {
        nama_sesi: namaSesi.trim(),
        tanggal_mulai: startIso,
        tanggal_selesai: endIso,
        durasi_menit: Math.round(durasiMenit),
        toleransi_terlambat_menit: Math.max(0, Math.round(toleransiMenit || 0)),
        setting_keamanan: {
          remedial_policy: scorePolicy,
          kktp_threshold: Math.min(100, Math.max(1, Math.round(kktpThreshold || 75))),
          tokenless: isTokenless,
          bypass_token: isTokenless,
        } as any,
      });
    },
    onSuccess: async () => {
      toast.success('Jadwal sesi remedial/susulan berhasil diperbarui');
      await queryClient.invalidateQueries({
        queryKey: cbtQueryKeys.jadwal(),
        exact: false,
        refetchType: 'all',
      });
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memperbarui sesi remedial');
    },
  });

  if (!jadwal) return null;

  const sec = (jadwal.setting_keamanan as Record<string, any>) || {};
  const targetSiswaCount = Array.isArray(sec.target_siswa_ids) ? sec.target_siswa_ids.length : 0;
  const upperName = String(jadwal.nama_sesi || '').toUpperCase();
  const isPureSusulan = upperName.includes('SUSULAN') && !upperName.includes('REMEDIAL');

  const applyQuickDurationEnd = (hoursToAdd: number) => {
    if (!startDateInput) return;
    const baseMs = new Date(localDateTimeInputToISO(startDateInput)).getTime();
    if (!Number.isFinite(baseMs)) return;
    const nextDate = new Date(baseMs + hoursToAdd * 60 * 60 * 1000);
    setEndDateInput(formatLocalDateTime(nextDate));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isPureSusulan ? 'Edit Sesi Ujian Susulan' : 'Edit Sesi Remedial & Susulan'}
      size="lg"
    >
      <div className="space-y-4">
        {/* Ringkasan Sesi */}
        <div
          className={cn(
            'rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2',
            isPureSusulan
              ? 'bg-sky-50/70 border-sky-200 dark:bg-sky-950/30 dark:border-sky-800/70'
              : 'bg-amber-50/70 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800/70'
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={cn(
                'p-2 rounded-lg shrink-0',
                isPureSusulan
                  ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
              )}
            >
              <Sparkles size={16} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {jadwal.BankSoal?.Mapel?.nama_mapel || jadwal.BankSoal?.judul_bank || 'Sesi Lanjutan'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                Daftar peserta &amp; bank soal tetap terjaga aman saat Anda memperbaiki jadwal.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {targetSiswaCount > 0 && (
              <Badge variant="outline" className="text-[11px] font-bold bg-white/80 dark:bg-slate-900">
                <Users size={11} className="mr-1" />
                {targetSiswaCount} Siswa
              </Badge>
            )}
            <Badge
              variant={jadwal.status === 'ACTIVE' ? 'success' : 'secondary'}
              className="text-[11px] font-bold"
            >
              {jadwal.status}
            </Badge>
          </div>
        </div>

        {/* Nama Sesi */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Nama Sesi
          </label>
          <input
            type="text"
            value={namaSesi}
            onChange={(e) => setNamaSesi(e.target.value)}
            placeholder="Contoh: [REMEDIAL & SUSULAN] PSAS - Bahasa Inggris"
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Tanggal & Jam Pelaksanaan */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/50 dark:bg-slate-900/40">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Calendar size={14} className="text-indigo-600 dark:text-indigo-400" />
              <span>Jadwal Pelaksanaan ({tzLabel})</span>
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[10px] text-slate-500 mr-1">Set cepat batas akhir:</span>
              {[
                { label: '+1 Jam', hours: 1 },
                { label: '+2 Jam', hours: 2 },
                { label: '+1 Hari', hours: 24 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickDurationEnd(preset.hours)}
                  className="px-2 py-0.5 text-[10px] font-bold rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Tanggal &amp; Jam Mulai ({tzLabel})
              </label>
              <input
                type="datetime-local"
                value={startDateInput}
                onChange={(e) => setStartDateInput(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Tanggal &amp; Jam Selesai ({tzLabel})
              </label>
              <input
                type="datetime-local"
                value={endDateInput}
                onChange={(e) => setEndDateInput(e.target.value)}
                className={cn(
                  'w-full px-3 py-2 text-xs sm:text-sm rounded-lg border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2',
                  isTimeInvalid
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 dark:border-slate-700 focus:ring-indigo-500'
                )}
              />
            </div>
          </div>

          {isTimeInvalid && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
              <AlertCircle size={13} />
              <span>Waktu selesai harus lebih besar dari waktu mulai.</span>
            </div>
          )}

          {/* Durasi & Toleransi */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                <Clock size={12} />
                Durasi Pengerjaan (Menit)
              </label>
              <input
                type="number"
                min={5}
                max={360}
                value={durasiMenit}
                onChange={(e) => setDurasiMenit(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Toleransi Terlambat (Menit)
              </label>
              <input
                type="number"
                min={0}
                max={180}
                value={toleransiMenit}
                onChange={(e) => setToleransiMenit(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Pengaturan Kebijakan Nilai & Akses Token */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
            <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
            <span>Kebijakan Nilai &amp; Akses Masuk</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Kebijakan Nilai Remedial
              </label>
              <select
                value={scorePolicy}
                onChange={(e) => setScorePolicy(e.target.value as RemedialScorePolicy)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="max_kktp">Batas Maksimal KKTP (Cap di KKTP)</option>
                <option value="highest">Ambil Nilai Tertinggi (Asli vs Remedial)</option>
                <option value="murni">Nilai Murni Hasil Remedial</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Ambang KKTP
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={kktpThreshold}
                onChange={(e) => setKktpThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isTokenless}
              onChange={(e) => setIsTokenless(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
              Bebas Token (Siswa terdaftar langsung bisa klik Mulai Ujian tanpa memasukkan token)
            </span>
          </label>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={updateMutation.isPending}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => updateMutation.mutate()}
            disabled={updateMutation.isPending || isTimeInvalid || !namaSesi.trim()}
            loading={updateMutation.isPending}
          >
            <Save size={14} className="mr-1.5" />
            <span>Simpan Perubahan</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
};
