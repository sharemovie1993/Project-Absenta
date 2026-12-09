import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import toast from 'react-hot-toast';
import useConfirm from '@/hooks/useConfirm';
import {
  Users,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  Eye,
  BarChart3,
  Search,
  MessageSquarePlus,
  Send,
} from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  bkAsesmenDigitalQueryKeys,
  type BkMonitoringParticipant,
} from '@/api/bkAsesmenDigital.api';
import { bpbkApi, bpbkQueryKeys } from '@/api/bpbk.api';
import { Label } from '@/components/ui/Label';

interface BkSessionMonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sesiId: string | null;
}

type SeverityTone = 'danger' | 'warning' | 'success' | 'neutral';

interface TonePalette {
  bar: string;
  text: string;
  badge: string;
  card: string;
  cardTitle: string;
  cardSub: string;
}

const TONE_PALETTE: Record<SeverityTone, TonePalette> = {
  danger: {
    bar: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    badge: 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300',
    card: 'bg-rose-50/75 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70',
    cardTitle: 'text-rose-950 dark:text-rose-100',
    cardSub: 'text-rose-700 dark:text-rose-300',
  },
  warning: {
    bar: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
    badge: 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300',
    card: 'bg-amber-50/75 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70',
    cardTitle: 'text-amber-950 dark:text-amber-100',
    cardSub: 'text-amber-700 dark:text-amber-300',
  },
  success: {
    bar: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
    badge: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300',
    card: 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70',
    cardTitle: 'text-emerald-950 dark:text-emerald-100',
    cardSub: 'text-emerald-700 dark:text-emerald-300',
  },
  neutral: {
    bar: 'bg-indigo-500',
    text: 'text-indigo-600 dark:text-indigo-400',
    badge: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300',
    card: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/70',
    cardTitle: 'text-indigo-950 dark:text-indigo-100',
    cardSub: 'text-indigo-700 dark:text-indigo-300',
  },
};

function detectBurdenInstrument(instrumen?: { tipe_scoring?: string | null; kode?: string | null; nama?: string | null } | null): boolean {
  if (instrumen?.tipe_scoring === 'CHECKLIST_BURDEN') return true;
  const hay = `${instrumen?.kode || ''} ${instrumen?.nama || ''}`.toUpperCase();
  return /DCM|AKPD|MASALAH|BEBAN|DEPRESI|CEMAS|RISIKO|STRES/.test(hay);
}

function resolveStatusTone(label?: string | null, pct?: number, isBurden = false): TonePalette {
  const s = String(label || '').toLowerCase();
  if (/kritis|tinggi|berat|darurat|berbahaya|parah|high|critical/.test(s)) {
    return TONE_PALETTE.danger;
  }
  if (/sedang|waspada|menengah|cukup|moderate|medium/.test(s)) {
    return TONE_PALETTE.warning;
  }
  if (/rendah|aman|normal|ringan|baik|sehat|low/.test(s)) {
    return TONE_PALETTE.success;
  }
  if (isBurden && typeof pct === 'number') {
    if (pct >= 60) return TONE_PALETTE.danger;
    if (pct >= 30) return TONE_PALETTE.warning;
    return TONE_PALETTE.success;
  }
  return TONE_PALETTE.neutral;
}

export const BkSessionMonitorModal: React.FC<BkSessionMonitorModalProps> = ({
  isOpen,
  onClose,
  sesiId,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUBMITTED' | 'IN_PROGRESS' | 'NOT_STARTED'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedParticipant, setSelectedParticipant] = useState<BkMonitoringParticipant | null>(null);
  const [konselingTarget, setKonselingTarget] = useState<BkMonitoringParticipant | null>(null);
  const [konselingTanggal, setKonselingTanggal] = useState(() => new Date().toISOString().split('T')[0]);
  const [konselingTipe, setKonselingTipe] = useState<'INDIVIDU' | 'KELOMPOK' | 'KARIR'>('INDIVIDU');
  const [konselingStatus, setKonselingStatus] = useState<'PROSES' | 'SELESAI'>('PROSES');
  const [konselingVisibility, setKonselingVisibility] = useState<'SENSITIVE' | 'LIMITED' | 'PUBLIC'>('SENSITIVE');
  const [konselingMasalah, setKonselingMasalah] = useState('');
  const [konselingSolusi, setKonselingSolusi] = useState('');
  const [savingKonseling, setSavingKonseling] = useState(false);
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.sesiMonitoring(sesiId || ''),
    queryFn: () => bkAsesmenDigitalApi.getSesiMonitoring(sesiId!),
    enabled: isOpen && Boolean(sesiId),
    refetchInterval: isOpen ? 15000 : false,
  });

  const monitor = data?.data;
  const isBurdenMode = useMemo(() => detectBurdenInstrument(monitor?.sesi?.Instrumen), [monitor?.sesi?.Instrumen]);

  const filteredParticipants = useMemo(() => {
    const list = monitor?.participants || [];
    return list.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.nama_siswa.toLowerCase().includes(q) ||
          (p.nis && p.nis.toLowerCase().includes(q)) ||
          (p.nama_kelas && p.nama_kelas.toLowerCase().includes(q)) ||
          (p.hasil_ringkas && p.hasil_ringkas.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [monitor?.participants, statusFilter, search]);

  const handleResetParticipant = async (p: BkMonitoringParticipant) => {
    if (!sesiId) return;
    const ok = await confirm({
      title: 'Reset Pengerjaan Siswa?',
      message: `Data pengerjaan ${p.nama_siswa} pada sesi ini (termasuk hasil yang tersinkron di Rekap Asesmen) akan dihapus agar siswa dapat mengisi ulang.`,
      confirmText: 'Ya, Reset',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (!ok) return;

    try {
      await bkAsesmenDigitalApi.resetAttempt(sesiId, p.siswa_id);
      toast.success(`Pengerjaan ${p.nama_siswa} berhasil direset`);
      refetch();
      queryClient.invalidateQueries({ queryKey: ['bpbk'] });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
        || (err instanceof Error ? err.message : 'Gagal mereset pengerjaan');
      toast.error(msg);
    }
  };

  const openKonselingModal = (p: BkMonitoringParticipant) => {
    const instrumenNama = monitor?.sesi?.Instrumen?.nama || monitor?.sesi?.judul || 'Asesmen BK';
    const isKarir = /karir|karier|riasec|holland|minat|bakat|jurusan/i.test(instrumenNama);
    const topDims = (p.skor_detail_json?.dimensions || [])
      .slice()
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 3)
      ?.map((d) => `${d.label} (${d.pct}%)`)
      .join(', ');

    const masalahLines = [
      `Tindak lanjut ${instrumenNama}: ${p.hasil_ringkas || 'Perlu pendampingan konseling BK'}.`,
      topDims ? `Dimensi menonjol: ${topDims}.` : '',
    ].filter(Boolean);

    setKonselingTarget(p);
    setKonselingTanggal(new Date().toISOString().split('T')[0]);
    setKonselingTipe(isKarir ? 'KARIR' : 'INDIVIDU');
    setKonselingStatus('PROSES');
    setKonselingVisibility('SENSITIVE');
    setKonselingMasalah(masalahLines.join('\n'));
    setKonselingSolusi(p.skor_detail_json?.recommendation || '');
  };

  const handleSubmitKonseling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!konselingTarget) return;
    if (!konselingMasalah.trim()) {
      toast.error('Uraian masalah wajib diisi');
      return;
    }

    setSavingKonseling(true);
    try {
      await bpbkApi.createKonseling({
        siswa_id: konselingTarget.siswa_id,
        tanggal: konselingTanggal,
        tipe: konselingTipe,
        masalah: konselingMasalah.trim(),
        solusi: konselingSolusi.trim() ? konselingSolusi.trim() : null,
        status: konselingStatus,
        visibility: konselingVisibility,
        kasus_bk_id: null,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: bpbkQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['bpbk'] }),
        queryClient.invalidateQueries({ queryKey: ['bpbk-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['konseling-history'] }),
      ]);
      toast.success(`Tindakan konseling untuk ${konselingTarget.nama_siswa} berhasil dicatat`);
      setKonselingTarget(null);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
        || (err instanceof Error ? err.message : 'Gagal mencatat tindakan konseling');
      toast.error(msg);
    } finally {
      setSavingKonseling(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="5xl"
        title={monitor?.sesi ? `Monitoring Sesi: ${monitor.sesi.judul}` : 'Monitoring Sesi Asesmen Digital'}
      >
        <div className="p-4 sm:p-6 space-y-5 max-h-[84vh] overflow-y-auto">
          {isLoading || !monitor ? (
            <div className="py-12 text-center text-xs text-slate-400">Memuat data monitoring sesi...</div>
          ) : (
            <>
              {/* Header Info + Refresh */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-[10px] font-black uppercase">
                      {monitor.sesi.Instrumen?.nama}
                    </Badge>
                    {monitor.sesi.wajib_token && monitor.sesi.token_sesi && (
                      <Badge variant="warning" className="text-[10px] font-mono font-black tracking-widest">
                        TOKEN: {monitor.sesi.token_sesi}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Hasil selesai otomatis masuk ke Rekap Hasil Asesmen BK (AsesmenSiswa).
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching} className="h-8 text-xs self-start">
                  <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetching ? 'animate-spin' : ''}`} />
                  Segarkan
                </Button>
              </div>

              {/* KPI 4 Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Sasaran</span>
                  <span className="text-xl font-black font-mono text-slate-800 dark:text-white flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-slate-400" /> {monitor.summary.total_target}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
                  <span className="text-[10px] font-bold uppercase text-emerald-600 block">Selesai</span>
                  <span className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> {monitor.summary.submitted_count}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                  <span className="text-[10px] font-bold uppercase text-amber-600 block">Sedang Mengerjakan</span>
                  <span className="text-xl font-black font-mono text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" /> {monitor.summary.in_progress_count}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Belum Mulai</span>
                  <span className="text-xl font-black font-mono text-slate-600 dark:text-slate-300">
                    {monitor.summary.not_started_count}
                  </span>
                </div>
              </div>

              {/* Distribusi Agregat Hasil Sesi */}
              {monitor.summary.submitted_count > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      <BarChart3 className="w-4 h-4 text-indigo-600" /> Sebaran Hasil Dominan
                    </div>
                    <div className="space-y-2">
                      {monitor.analytics.dominant_distribution.slice(0, 6)?.map((item) => {
                        const tone = resolveStatusTone(item.label, undefined, isBurdenMode);
                        return (
                          <div key={item.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-300 truncate pr-2">{item.label}</span>
                              <span className={`font-mono font-bold shrink-0 ${tone.text}`}>
                                {item.count} siswa ({item.pct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${item.pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      <BarChart3 className={`w-4 h-4 ${isBurdenMode ? 'text-rose-600' : 'text-emerald-600'}`} /> Rata-rata Skor Per Dimensi
                    </div>
                    <div className="space-y-2">
                      {monitor.analytics.dimension_averages?.map((dim) => {
                        const tone = isBurdenMode
                          ? resolveStatusTone(undefined, dim.avg_pct, true)
                          : TONE_PALETTE.success;
                        return (
                          <div key={dim.kode} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-300 truncate pr-2">{dim.label}</span>
                              <span className={`font-mono font-bold shrink-0 ${tone.text}`}>
                                {dim.avg_pct}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${dim.avg_pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Filter & Tabel Peserta */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {([
                      { id: 'ALL', label: 'Semua' },
                      { id: 'SUBMITTED', label: 'Selesai' },
                      { id: 'IN_PROGRESS', label: 'Mengerjakan' },
                      { id: 'NOT_STARTED', label: 'Belum Mulai' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                          statusFilter === tab.id
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari siswa / kelas / hasil..."
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-2.5">Siswa &amp; Kelas</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Progres</th>
                        <th className="px-3 py-2.5">Hasil Ringkas</th>
                        <th className="px-3 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredParticipants.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                            Tidak ada peserta yang sesuai filter.
                          </td>
                        </tr>
                      ) : (
                        filteredParticipants.map((p) => (
                          <tr key={p.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-slate-800 dark:text-white">{p.nama_siswa}</div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                {p.nama_kelas} • {p.nis}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              {p.status === 'SUBMITTED' ? (
                                <Badge variant="success" className="text-[10px]">Selesai</Badge>
                              ) : p.status === 'IN_PROGRESS' ? (
                                <Badge variant="warning" className="text-[10px]">Mengerjakan</Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] text-slate-400">Belum Mulai</Badge>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono">
                              {p.answered_count}/{p.total_questions}
                            </td>
                            <td className="px-3 py-2.5 max-w-xs">
                              {p.hasil_ringkas ? (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold leading-snug ${resolveStatusTone(p.hasil_ringkas, undefined, isBurdenMode).badge}`}
                                >
                                  {p.hasil_ringkas}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right space-x-1 whitespace-nowrap">
                              {p.skor_detail_json && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setSelectedParticipant(p)}
                                  className="h-7 px-2 text-indigo-600"
                                  title="Lihat rincian skor"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {p.status === 'SUBMITTED' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openKonselingModal(p)}
                                  className="h-7 px-2 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                  title="Tindak lanjut ke Tindakan Konseling BK"
                                >
                                  <MessageSquarePlus className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {p.status !== 'NOT_STARTED' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleResetParticipant(p)}
                                  className="h-7 px-2 text-rose-600"
                                  title="Reset pengerjaan siswa"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Modal Detail Skor Siswa */}
      <Modal
        isOpen={Boolean(selectedParticipant)}
        onClose={() => setSelectedParticipant(null)}
        size="xl"
        title={selectedParticipant ? `Detail Hasil: ${selectedParticipant.nama_siswa}` : 'Detail Hasil'}
      >
        {selectedParticipant?.skor_detail_json && (() => {
          const detailTone = resolveStatusTone(selectedParticipant.hasil_ringkas, undefined, isBurdenMode);
          return (
          <div className="p-4 sm:p-6 space-y-4">
            <div className={`p-3.5 rounded-xl border ${detailTone.card}`}>
              <span className={`text-[10px] font-bold uppercase block ${detailTone.text}`}>Kesimpulan</span>
              <div className={`text-sm font-black mt-0.5 ${detailTone.cardTitle}`}>
                {selectedParticipant.hasil_ringkas}
              </div>
            </div>

            <div className="space-y-2">
              {selectedParticipant.skor_detail_json.dimensions?.map((d) => {
                const dimTone = isBurdenMode ? resolveStatusTone(undefined, d.pct, true) : TONE_PALETTE.neutral;
                return (
                  <div key={d.kode} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold">{d.label}</span>
                      <span className={`font-mono font-bold ${dimTone.text}`}>{d.pct}% ({d.score}/{d.max_score})</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${dimTone.bar}`} style={{ width: `${d.pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold block mb-1 text-slate-800 dark:text-white">Rekomendasi Layanan BK:</span>
              {selectedParticipant.skor_detail_json.recommendation}
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setSelectedParticipant(null)}>Tutup</Button>
              <Button
                onClick={() => {
                  const target = selectedParticipant;
                  setSelectedParticipant(null);
                  if (target) openKonselingModal(target);
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <MessageSquarePlus className="w-4 h-4 mr-1.5" />
                Tindak Lanjut Konseling
              </Button>
            </div>
          </div>
          );
        })()}
      </Modal>

      {/* Modal Catat Tindakan Konseling (Tersambung langsung dari Hasil Asesmen BK) */}
      <Modal
        isOpen={Boolean(konselingTarget)}
        onClose={() => !savingKonseling && setKonselingTarget(null)}
        closeOnOutsideClick={false}
        size="lg"
        title={konselingTarget ? `Tindakan Konseling: ${konselingTarget.nama_siswa}` : 'Tindakan Konseling'}
      >
        {konselingTarget && (() => {
          const kTone = resolveStatusTone(konselingTarget.hasil_ringkas, undefined, isBurdenMode);
          return (
          <form onSubmit={handleSubmitKonseling} className="p-4 sm:p-6 space-y-4">
            <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${kTone.card}`}>
              <div>
                <div className={`text-xs font-black ${kTone.cardTitle}`}>
                  {konselingTarget.nama_siswa}
                </div>
                <div className={`text-[11px] font-mono ${kTone.cardSub}`}>
                  {konselingTarget.nama_kelas} • {konselingTarget.nis}
                </div>
              </div>
              {konselingTarget.hasil_ringkas && (
                <Badge variant="outline" className={`text-[10px] font-bold self-start sm:self-center ${kTone.badge}`}>
                  {konselingTarget.hasil_ringkas}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Tanggal Konseling</Label>
                <Input
                  type="date"
                  value={konselingTanggal}
                  onChange={(e) => setKonselingTanggal(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Tipe Layanan</Label>
                <select
                  value={konselingTipe}
                  onChange={(e) => setKonselingTipe(e.target.value as 'INDIVIDU' | 'KELOMPOK' | 'KARIR')}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="INDIVIDU">Konseling Individu</option>
                  <option value="KELOMPOK">Konseling Kelompok</option>
                  <option value="KARIR">Konseling Karir</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Status Tindakan</Label>
                <select
                  value={konselingStatus}
                  onChange={(e) => setKonselingStatus(e.target.value as 'PROSES' | 'SELESAI')}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="PROSES">Dalam Proses</option>
                  <option value="SELESAI">Selesai</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Kerahasiaan</Label>
                <select
                  value={konselingVisibility}
                  onChange={(e) => setKonselingVisibility(e.target.value as 'SENSITIVE' | 'LIMITED' | 'PUBLIC')}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="SENSITIVE">Sensitif (Hanya Guru BK)</option>
                  <option value="LIMITED">Terbatas (BK + Wali Kelas)</option>
                  <option value="PUBLIC">Publik (Seluruh Guru)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">Uraian Masalah / Hasil Asesmen</Label>
              <textarea
                rows={3}
                value={konselingMasalah}
                onChange={(e) => setKonselingMasalah(e.target.value)}
                required
                placeholder="Tuliskan permasalahan atau temuan asesmen yang ditindaklanjuti..."
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">Rencana Tindakan / Solusi BK</Label>
              <textarea
                rows={3}
                value={konselingSolusi}
                onChange={(e) => setKonselingSolusi(e.target.value)}
                placeholder="Rencana pendampingan, intervensi, atau tindak lanjut konseling..."
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setKonselingTarget(null)}
                disabled={savingKonseling}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={savingKonseling}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                {savingKonseling ? 'Menyimpan...' : 'Simpan Tindakan Konseling'}
              </Button>
            </div>
          </form>
          );
        })()}
      </Modal>
    </>
  );
};
