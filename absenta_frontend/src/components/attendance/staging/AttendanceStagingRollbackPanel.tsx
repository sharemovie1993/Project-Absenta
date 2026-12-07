import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import {
  attendanceStagingApi,
  type ManualBackfillRollbackPreview,
  type RollbackAgendaType,
} from '@/api/attendance-staging.api';

export interface AttendanceStagingRollbackPanelProps {
  classOptions: Array<{ id: string; nama_kelas: string; tingkat: number; jurusan_nama?: string }>;
  isGuardEnabled: boolean;
  onSuccess: () => void;
  onClose: () => void;
}

const AGENDA_OPTIONS: Array<{ key: RollbackAgendaType; label: string; desc: string }> = [
  { key: 'KETARUNAAN', label: 'Ketarunaan', desc: 'Apel / Pembiasaan Pagi' },
  { key: 'UPACARA', label: 'Upacara', desc: 'Upacara Bendera Senin' },
  { key: 'DUHA', label: 'Duha', desc: 'Pembiasaan Sholat Duha' },
  { key: 'APEL_SORE', label: 'Apel Sore', desc: 'Apel Penutupan Sore' },
];

const HARI_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

function formatTanggalShort(dStr: string): string {
  if (!dStr) return '-';
  const d = new Date(`${dStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dStr;
  const dayName = HARI_NAMES[d.getUTCDay()];
  const dateFormatted = d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${dayName}, ${dateFormatted}`;
}

export const AttendanceStagingRollbackPanel: React.FC<AttendanceStagingRollbackPanelProps> = React.memo(({
  classOptions,
  isGuardEnabled,
  onSuccess,
  onClose,
}) => {
  const queryClient = useQueryClient();

  // Filters
  const [rangeStart, setRangeStart] = useState<string>('');
  const [rangeEnd, setRangeEnd] = useState<string>('');
  const [singleDate, setSingleDate] = useState<string>('');
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  const [selectedTypes, setSelectedTypes] = useState<RollbackAgendaType[]>([
    'KETARUNAAN',
    'UPACARA',
    'DUHA',
    'APEL_SORE',
  ]);
  const [allClassesMode, setAllClassesMode] = useState<boolean>(true);
  const [selectedKelasIds, setSelectedKelasIds] = useState<string[]>([]);
  const [kelasSearch, setKelasSearch] = useState<string>('');
  const [onlyBackfill, setOnlyBackfill] = useState<boolean>(true);

  // Preview & Execution State
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(false);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [previewData, setPreviewData] = useState<ManualBackfillRollbackPreview | null>(null);
  const [confirmChecked, setConfirmChecked] = useState<boolean>(false);

  const resetPreview = () => {
    setPreviewData(null);
    setConfirmChecked(false);
  };

  const handleAddDateRange = () => {
    if (!rangeStart || !rangeEnd) {
      toast.error('Mohon pilih tanggal awal dan tanggal akhir.');
      return;
    }
    const start = new Date(`${rangeStart}T00:00:00Z`);
    const end = new Date(`${rangeEnd}T00:00:00Z`);
    if (start > end) {
      toast.error('Tanggal awal tidak boleh lebih besar dari tanggal akhir.');
      return;
    }
    const generated: string[] = [];
    const cur = new Date(start.getTime());
    while (cur <= end && generated.length < 62) {
      generated.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    const merged = Array.from(new Set([...selectedDates, ...generated])).sort();
    setSelectedDates(merged);
    resetPreview();
    toast.success(`Ditambahkan ${generated.length} tanggal ke target hapus.`);
  };

  const handleAddSingleDate = () => {
    if (!singleDate) return;
    if (selectedDates.includes(singleDate)) {
      toast.error('Tanggal tersebut sudah ada dalam daftar.');
      return;
    }
    setSelectedDates([...selectedDates, singleDate].sort());
    setSingleDate('');
    resetPreview();
  };

  const handleRemoveDate = (dStr: string) => {
    setSelectedDates((prev) => prev.filter((d) => d !== dStr));
    resetPreview();
  };

  const toggleType = (key: RollbackAgendaType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) {
          toast.error('Minimal pilih 1 jenis kegiatan.');
          return prev;
        }
        return prev.filter((t) => t !== key);
      }
      return [...prev, key];
    });
    resetPreview();
  };

  const filteredClassOptions = useMemo(() => {
    const q = kelasSearch.trim().toLowerCase();
    if (!q) return classOptions;
    return classOptions.filter(
      (c) =>
        c.nama_kelas.toLowerCase().includes(q) ||
        (c.jurusan_nama || '').toLowerCase().includes(q)
    );
  }, [classOptions, kelasSearch]);

  const toggleKelasId = (id: string) => {
    setSelectedKelasIds((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    );
    resetPreview();
  };

  const buildPayload = () => ({
    dates: selectedDates,
    kelas_ids: allClassesMode ? [] : selectedKelasIds,
    jenis_kegiatan_list: selectedTypes,
    only_backfill: onlyBackfill,
  });

  const handlePreview = async () => {
    if (selectedDates.length === 0) {
      toast.error('Minimal pilih 1 tanggal untuk diperiksa.');
      return;
    }
    if (!allClassesMode && selectedKelasIds.length === 0) {
      toast.error('Mohon pilih minimal 1 rombel kelas atau gunakan mode Semua Rombel.');
      return;
    }
    setIsPreviewLoading(true);
    setConfirmChecked(false);
    try {
      const res = await attendanceStagingApi.previewManualBackfillRollback(buildPayload());
      if (res.success) {
        setPreviewData(res.data);
        if (res.data.total_sessions === 0) {
          toast('Tidak ditemukan sesi yang cocok dengan filter tersebut.', { icon: 'ℹ️' });
        }
      } else {
        toast.error(res.message || 'Gagal memuat pratinjau rollback.');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memuat pratinjau rollback.');
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleExecuteRollback = async () => {
    if (!isGuardEnabled) {
      toast.error('Guard Event Resmi sedang dikunci oleh Admin.');
      return;
    }
    if (!previewData || previewData.total_sessions === 0 || !confirmChecked) return;

    setIsExecuting(true);
    try {
      const res = await attendanceStagingApi.executeManualBackfillRollback(buildPayload());
      if (res.success) {
        toast.success(
          res.message ||
            `Berhasil menghapus ${res.data.deleted_sessions} sesi dan ${res.data.deleted_absen_siswa} absen siswa.`
        );
        await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: ['attendance-staging'] }),
          queryClient.invalidateQueries({ queryKey: ['ketarunaan'] }),
          queryClient.invalidateQueries({ queryKey: ['ketarunaan-stats'] }),
          queryClient.invalidateQueries({ queryKey: ['ketarunaan-laporan-kelas'] }),
          queryClient.invalidateQueries({ queryKey: ['ketarunaan-laporan-tim'] }),
          queryClient.invalidateQueries({ queryKey: ['ketarunaan-sesi'] }),
        ]);
        resetPreview();
        onSuccess();
      } else {
        toast.error(res.message || 'Gagal menjalankan rollback.');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menjalankan rollback.');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Warning / Scope Safety Strip */}
      <div className="p-3 rounded-xl bg-rose-50/90 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
        <div className="text-[11px] text-rose-900 dark:text-rose-200 leading-relaxed">
          <strong className="font-extrabold">Mode Rollback / Hapus Backfill Ketarunaan:</strong>{' '}
          Gunakan panel ini untuk membersihkan sesi presensi non-KBM (Ketarunaan, Upacara, Duha, Apel Sore) yang salah tercentang pada tanggal libur.{' '}
          <span className="font-bold">Sesi KBM tidak akan tersentuh</span> oleh fitur ini.
        </div>
      </div>

      {/* 1. Multi-Tanggal Target */}
      <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-rose-600" />
            1. Pilih Tanggal yang Akan Dihapus
          </span>
          <div className="flex items-center gap-2">
            {selectedDates.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDates([]);
                  resetPreview();
                }}
                className="text-[11px] text-rose-600 hover:underline font-bold cursor-pointer"
              >
                Reset Tanggal
              </button>
            )}
            <Badge variant="secondary" className="text-[10px] font-bold">
              {selectedDates.length} Tanggal Terpilih
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end bg-slate-50/70 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-200/60 dark:border-slate-800">
          <div className="lg:col-span-3">
            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="w-full h-8 text-xs font-semibold px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="w-full h-8 text-xs font-semibold px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="lg:col-span-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddDateRange}
              className="w-full h-8 text-[11px] font-bold border-rose-200 text-rose-700 bg-rose-50/70 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Rentang
            </Button>
          </div>
          <div className="lg:col-span-2">
            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
              Atau 1 Tanggal
            </label>
            <input
              type="date"
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value)}
              className="w-full h-8 text-xs font-semibold px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="lg:col-span-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddSingleDate}
              disabled={!singleDate}
              className="w-full h-8 text-[11px] font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Tambah Tgl
            </Button>
          </div>
        </div>

        {selectedDates.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {selectedDates.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-[11px] font-bold"
              >
                <span>{formatTanggalShort(d)}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveDate(d)}
                  className="hover:text-rose-600 cursor-pointer"
                  title="Hapus tanggal ini dari daftar"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 2. Jenis Kegiatan + Sumber + Sasaran Rombel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Left: Jenis Kegiatan & Sumber Sesi */}
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 block">
              2. Jenis Kegiatan Siklus (Non-KBM)
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {AGENDA_OPTIONS.map((opt) => {
                const active = selectedTypes.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleType(opt.key)}
                    className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-400 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                        : 'bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold">{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                    </div>
                    <p className="text-[10px] opacity-80 truncate">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 block">
              Filter Sumber Sesi
            </span>
            <div className="space-y-1.5">
              <label className="flex items-start gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 cursor-pointer">
                <input
                  type="radio"
                  name="onlyBackfillFilter"
                  checked={onlyBackfill}
                  onChange={() => {
                    setOnlyBackfill(true);
                    resetPreview();
                  }}
                  className="mt-0.5 text-rose-600"
                />
                <div className="text-[11px]">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Hanya Sesi Hasil Backfill / Staging (Aman)
                  </div>
                  <div className="text-slate-500 text-[10px]">
                    Menyaring sesi yang tercatat berasal dari Backfill Manual / Google Sheet.
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 cursor-pointer">
                <input
                  type="radio"
                  name="onlyBackfillFilter"
                  checked={!onlyBackfill}
                  onChange={() => {
                    setOnlyBackfill(false);
                    resetPreview();
                  }}
                  className="mt-0.5 text-rose-600"
                />
                <div className="text-[11px]">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Semua Sesi Siklus di Tanggal Ini (Termasuk Template/Libur)
                  </div>
                  <div className="text-slate-500 text-[10px]">
                    Gunakan ini bila sesi placeholder tanggal libur ikut ter-update jadi Hadir.
                  </div>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Right: Target Rombel */}
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-rose-600" />
                3. Sasaran Rombel Kelas
              </span>
              <div className="inline-flex rounded-lg p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-[10px] font-extrabold">
                <button
                  type="button"
                  onClick={() => {
                    setAllClassesMode(true);
                    resetPreview();
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    allClassesMode
                      ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Semua Rombel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllClassesMode(false);
                    resetPreview();
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    !allClassesMode
                      ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Pilih Rombel ({selectedKelasIds.length})
                </button>
              </div>
            </div>

            {allClassesMode ? (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                Menargetkan <strong className="text-slate-900 dark:text-white">seluruh {classOptions.length} rombel kelas</strong> pada tanggal yang dipilih. Cocok untuk menghapus tanggal libur nasional/sekolah.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={kelasSearch}
                      onChange={(e) => setKelasSearch(e.target.value)}
                      placeholder="Cari rombel..."
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedKelasIds(classOptions.map((c) => c.id));
                      resetPreview();
                    }}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer shrink-0"
                  >
                    Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedKelasIds([]);
                      resetPreview();
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer shrink-0"
                  >
                    Kosongkan
                  </button>
                </div>
                <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-1">
                  {filteredClassOptions.map((k) => {
                    const checked = selectedKelasIds.includes(k.id);
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => toggleKelasId(k.id)}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-left truncate cursor-pointer transition-colors ${
                          checked
                            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-400 text-rose-800 dark:text-rose-200'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {k.nama_kelas}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
            <Button
              type="button"
              onClick={handlePreview}
              disabled={isPreviewLoading || selectedDates.length === 0 || (!allClassesMode && selectedKelasIds.length === 0)}
              className="h-9 px-4 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-xs font-extrabold rounded-xl gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isPreviewLoading ? 'Memeriksa Data...' : 'Cek & Pratinjau Data'}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* 3. Dry-Run Preview Result */}
      {previewData && (
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          {previewData.total_sessions === 0 ? (
            <div className="py-5 text-center space-y-1">
              <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
              <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                Tidak ada sesi yang cocok dengan filter tersebut.
              </p>
              <p className="text-[11px] text-slate-500">
                Bila sesi tercatat dari template sistem, coba pilih opsi &ldquo;Semua Sesi Siklus di Tanggal Ini&rdquo; lalu cek ulang.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60">
                  <span className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300 block">
                    Sesi Akan Dihapus
                  </span>
                  <span className="text-xl font-black font-mono text-rose-700 dark:text-rose-300">
                    {previewData.total_sessions} Sesi
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
                  <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 block">
                    Baris Absen Siswa
                  </span>
                  <span className="text-xl font-black font-mono text-amber-700 dark:text-amber-300">
                    {previewData.total_absen_siswa} Entri
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 block">
                    Absen Pendamping / Guru
                  </span>
                  <span className="text-xl font-black font-mono text-slate-800 dark:text-slate-100">
                    {previewData.total_absen_guru} Entri
                  </span>
                </div>
              </div>

              {previewData.by_date.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {previewData.by_date.map((d) => (
                    <span
                      key={d.date}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                    >
                      {formatTanggalShort(d.date)}: {d.sessions} sesi • {d.absen_siswa} siswa
                    </span>
                  ))}
                </div>
              )}

              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5 text-left font-bold">Tanggal</th>
                      <th className="py-1.5 px-2.5 text-left font-bold">Kelas</th>
                      <th className="py-1.5 px-2.5 text-left font-bold">Kegiatan</th>
                      <th className="py-1.5 px-2.5 text-center font-bold">Absen Siswa</th>
                      <th className="py-1.5 px-2.5 text-left font-bold">Sumber</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {previewData.sample_sessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-1.5 px-2.5 font-mono">{s.tanggal_iso}</td>
                        <td className="py-1.5 px-2.5 font-bold">{s.kelas_nama}</td>
                        <td className="py-1.5 px-2.5">{s.jenis_kegiatan}</td>
                        <td className="py-1.5 px-2.5 text-center font-mono">{s.absen_siswa_count}</td>
                        <td className="py-1.5 px-2.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                              s.is_backfill
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {s.is_backfill ? 'Backfill / Staging' : 'Reguler / Template'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-rose-600"
                />
                <span className="text-xs font-bold text-rose-900 dark:text-rose-200 leading-snug">
                  Saya paham tindakan ini bersifat permanen dan yakin menghapus{' '}
                  <strong>{previewData.total_sessions} sesi</strong> beserta{' '}
                  <strong>{previewData.total_absen_siswa} catatan kehadiran siswa</strong>.
                </span>
              </label>
            </>
          )}
        </div>
      )}

      {/* Footer Actions */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={onClose} disabled={isExecuting}>
          Tutup
        </Button>

        {previewData && previewData.total_sessions > 0 && (
          <Button
            type="button"
            disabled={!confirmChecked || !isGuardEnabled || isExecuting}
            onClick={handleExecuteRollback}
            title={!isGuardEnabled ? 'Guard Event Resmi harus dibuka Admin sebelum menghapus.' : undefined}
            className="bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-black text-xs px-5 gap-1.5 cursor-pointer shadow-sm"
          >
            {!isGuardEnabled ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
            <span>
              {isExecuting
                ? 'Menghapus Sesi Backfill...'
                : !isGuardEnabled
                ? 'Terkunci Guard Admin'
                : `Hapus Permanen (${previewData.total_sessions} Sesi)`}
            </span>
          </Button>
        )}
      </div>
    </div>
  );
});

AttendanceStagingRollbackPanel.displayName = 'AttendanceStagingRollbackPanel';
