import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Vote,
  Plus,
  Trash2,
  X,
  Lock,
  Unlock,
  CheckCircle2,
  Users,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, Input } from '@/components/ui';
import { rapatApi, rapatQueryKeys, type RapatMasterItem, type RapatPollingItem } from '@/api/academic/rapat.api';

interface RapatVotingModalProps {
  isOpen: boolean;
  onClose: () => void;
  rapat: RapatMasterItem | null;
}

export const RapatVotingModal: React.FC<RapatVotingModalProps> = ({
  isOpen,
  onClose,
  rapat,
}) => {
  const queryClient = useQueryClient();
  const [judulVoting, setJudulVoting] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [options, setOptions] = useState<string[]>(['Setuju', 'Tidak Setuju', 'Abstain']);
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [requireAttendance, setRequireAttendance] = useState(false);
  const [isBatchCreating, setIsBatchCreating] = useState(false);

  const { data: pollings = [], isLoading } = useQuery({
    queryKey: [...rapatQueryKeys.detail(rapat?.id || ''), 'pollings'],
    queryFn: () => rapatApi.getPollings(rapat!.id),
    enabled: isOpen && Boolean(rapat?.id),
    refetchInterval: isOpen ? 5000 : false,
  });

  const invalidateAll = () => {
    if (rapat?.id) {
      queryClient.invalidateQueries({ queryKey: [...rapatQueryKeys.detail(rapat.id), 'pollings'] });
      queryClient.invalidateQueries({ queryKey: [...rapatQueryKeys.detail(rapat.id), 'live-monitor'] });
    }
    queryClient.invalidateQueries({ queryKey: rapatQueryKeys.active() });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      rapatApi.createPolling(rapat!.id, {
        judul_voting: judulVoting.trim(),
        deskripsi: deskripsi.trim() || undefined,
        options: options.map((o) => o.trim()).filter(Boolean),
        is_anonymous: isAnonymous,
        require_attendance: requireAttendance,
        status: 'OPEN',
      }),
    onSuccess: () => {
      toast.success('Topik voting berhasil dibuat dan langsung dibuka!');
      setJudulVoting('');
      setDeskripsi('');
      setOptions(['Setuju', 'Tidak Setuju', 'Abstain']);
      invalidateAll();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err.message || 'Gagal membuat voting');
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ pollingId, status }: { pollingId: string; status: 'DRAFT' | 'OPEN' | 'CLOSED' }) =>
      rapatApi.updatePollingStatus(pollingId, status),
    onSuccess: (_, vars) => {
      toast.success(vars.status === 'OPEN' ? 'Voting dibuka!' : 'Voting ditutup.');
      invalidateAll();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengubah status voting');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (pollingId: string) => rapatApi.deletePolling(pollingId),
    onSuccess: () => {
      toast.success('Topik voting dihapus.');
      invalidateAll();
    },
  });

  if (!isOpen || !rapat) return null;

  const handleAddOption = () => {
    if (options.length >= 10) return;
    setOptions([...options, '']);
  };

  const handleOptionChange = (idx: number, val: string) => {
    const next = [...options];
    next[idx] = val;
    setOptions(next);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions(options.filter((_, i) => i !== idx));
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!judulVoting.trim()) {
      toast.error('Judul pertanyaan voting wajib diisi');
      return;
    }
    const validOpts = options.map((o) => o.trim()).filter(Boolean);
    if (validOpts.length < 2) {
      toast.error('Minimal 2 opsi pilihan voting');
      return;
    }
    createMutation.mutate();
  };

  const handleLoadSatisfactionSurvey = async () => {
    const surveyItems = [
      {
        judul_voting: '1. Kemudahan Penggunaan Aplikasi Absenta (HP & Laptop)',
        deskripsi: 'Bagaimana tingkat kemudahan penggunaan aplikasi Absenta dalam aktivitas mengajar sehari-hari?',
        options: ['Sangat Mudah', 'Mudah', 'Cukup (Perlu Pembiasaan)', 'Sulit'],
      },
      {
        judul_voting: '2. Efisiensi Waktu & Pengurangan Beban Administrasi',
        deskripsi: 'Apakah Absenta mempercepat presensi KBM, jurnal mengajar, dan input nilai rapor dibanding cara manual?',
        options: ['Sangat Membantu', 'Membantu', 'Biasa Saja', 'Belum Membantu'],
      },
      {
        judul_voting: '3. Akurasi & Keterbukaan Data Akademik',
        deskripsi: 'Bagaimana penilaian Bapak/Ibu terhadap akurasi dan kemudahan pemantauan rekap absensi serta progres rapor?',
        options: ['Sangat Akurat & Jelas', 'Baik', 'Cukup', 'Perlu Perbaikan'],
      },
      {
        judul_voting: '4. Kestabilan & Kecepatan Akses Aplikasi',
        deskripsi: 'Bagaimana kelancaran akses aplikasi Absenta saat digunakan bersama-sama di lingkungan sekolah?',
        options: ['Sangat Lancar', 'Lancar', 'Kadang Lambat', 'Sering Kendala'],
      },
      {
        judul_voting: '5. Dukungan Teknis & Respons Perbaikan',
        deskripsi: 'Bagaimana kecepatan penanganan kendala/masukan selama masa implementasi Absenta?',
        options: ['Sangat Cepat & Responsif', 'Baik', 'Cukup', 'Lambat'],
      },
      {
        judul_voting: '6. Rekomendasi Kelanjutan Aplikasi ke Kepala Sekolah',
        deskripsi: 'Apakah Bapak/Ibu merekomendasikan Absenta untuk ditetapkan sebagai sistem resmi sekolah semester berikutnya?',
        options: ['Sangat Setuju Dilanjutkan', 'Setuju dengan Catatan', 'Tidak Setuju', 'Abstain'],
      },
    ];

    try {
      setIsBatchCreating(true);
      for (const item of surveyItems) {
        await rapatApi.createPolling(rapat.id, {
          ...item,
          is_anonymous: isAnonymous,
          require_attendance: requireAttendance,
          status: 'OPEN',
        });
      }
      toast.success('6 pertanyaan Survei Kepuasan berhasil dibuat & langsung dibuka!');
      invalidateAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err.message || 'Gagal memuat paket survei');
    } finally {
      setIsBatchCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-violet-600 to-indigo-600 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Vote className="w-5 h-5" />
              <h3 className="text-base font-extrabold">Voting & Pemungutan Suara Rapat</h3>
            </div>
            <p className="text-xs text-white/85 truncate mt-0.5">{rapat.judul_rapat}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-slate-50/70 dark:bg-slate-950/40">
          {/* Kiri: Form Buat Topik Voting Baru */}
          <form
            onSubmit={handleCreate}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5 h-fit"
          >
            {/* 1-Klik Paket Survei Kepuasan */}
            <div className="p-3 rounded-xl bg-gradient-to-r from-violet-50 to-indigo-50 dark:from-violet-950/40 dark:to-indigo-950/40 border border-violet-200 dark:border-violet-800/70 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-violet-800 dark:text-violet-200">
                <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                <span>Paket Cepat (6 Pertanyaan Sekaligus)</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                Buat otomatis 6 aspek survei kepuasan pengguna untuk bahan pengajuan ke Kepala Sekolah.
              </p>
              <Button
                type="button"
                size="sm"
                disabled={isBatchCreating}
                onClick={handleLoadSatisfactionSurvey}
                className="w-full bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold h-8"
              >
                {isBatchCreating ? 'Membuat 6 Pertanyaan...' : '+ Muat Survei Kepuasan (6 Pertanyaan)'}
              </Button>
            </div>

            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 pt-1">
              <Plus className="w-4 h-4" />
              Buat Topik Voting Satuan
            </h4>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Pertanyaan / Keputusan Voting *
              </label>
              <Input
                value={judulVoting}
                onChange={(e) => setJudulVoting(e.target.value)}
                placeholder="Mis. Persetujuan Jadwal Pembagian Rapor"
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Keterangan (Opsional)
              </label>
              <Input
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Catatan singkat untuk peserta..."
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Opsi Pilihan (Min. 2)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOptions(['Sangat Puas', 'Puas', 'Cukup', 'Kurang Puas'])}
                    className="text-[10px] font-bold text-violet-600 hover:underline cursor-pointer"
                    title="Gunakan skala kepuasan 4 tingkat"
                  >
                    Skala Kepuasan
                  </button>
                  <button
                    type="button"
                    onClick={handleAddOption}
                    className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Tambah Opsi
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <Input
                      value={opt}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      placeholder={`Opsi ${idx + 1}`}
                      className="text-xs h-8 flex-1"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Hapus opsi"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  Voting Rahasia (Anonim)
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireAttendance}
                  onChange={(e) => setRequireAttendance(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  Wajib sudah scan hadir untuk memilih
                </span>
              </label>
            </div>

            <Button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold h-9"
            >
              {createMutation.isPending ? 'Menyimpan...' : 'Buat & Buka Voting Sekarang'}
            </Button>
          </form>

          {/* Kanan: Daftar Voting & Hasil Live */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Daftar Voting ({pollings.length})
              </h4>
              <span className="text-[11px] text-slate-400">Auto-refresh 5 detik</span>
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
                Memuat data voting...
              </div>
            ) : pollings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-1">
                <Vote className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="font-semibold text-slate-600 dark:text-slate-300">
                  Belum ada topik voting pada rapat ini.
                </p>
                <p>Buat topik voting di sebelah kiri agar peserta dapat memilih via HP.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {pollings.map((poll: RapatPollingItem) => (
                  <div
                    key={poll.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              poll.status === 'OPEN'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {poll.status === 'OPEN' ? '🟢 DIBUKA' : '🔒 DITUTUP'}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold flex items-center gap-1">
                            <Users className="w-3 h-3" /> {poll.total_votes} Suara
                          </span>
                          {poll.is_anonymous && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 font-semibold flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3" /> Anonim
                            </span>
                          )}
                        </div>
                        <h5 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                          {poll.judul_voting}
                        </h5>
                        {poll.deskripsi && (
                          <p className="text-xs text-slate-500 mt-0.5">{poll.deskripsi}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            statusMutation.mutate({
                              pollingId: poll.id,
                              status: poll.status === 'OPEN' ? 'CLOSED' : 'OPEN',
                            })
                          }
                          className="h-7 px-2 text-[11px]"
                        >
                          {poll.status === 'OPEN' ? (
                            <>
                              <Lock className="w-3 h-3 mr-1" /> Tutup
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3 mr-1" /> Buka
                            </>
                          )}
                        </Button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('Hapus topik voting ini beserta seluruh suaranya?')) {
                              deleteMutation.mutate(poll.id);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                          title="Hapus voting"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Opsi & Progress Bar */}
                    <div className="space-y-2">
                      {poll.options.map((opt) => (
                        <div key={opt.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-500" />
                              {opt.label}
                            </span>
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {opt.count} ({opt.percentage}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
                              style={{ width: `${opt.percentage}%` }}
                            />
                          </div>
                          {!poll.is_anonymous && opt.voters && opt.voters.length > 0 && (
                            <p className="text-[10px] text-slate-400 truncate">
                              Pemilih: {opt.voters.join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
