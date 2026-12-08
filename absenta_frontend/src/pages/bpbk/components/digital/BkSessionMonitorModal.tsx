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
} from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  bkAsesmenDigitalQueryKeys,
  type BkMonitoringParticipant,
} from '@/api/bkAsesmenDigital.api';

interface BkSessionMonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sesiId: string | null;
}

export const BkSessionMonitorModal: React.FC<BkSessionMonitorModalProps> = ({
  isOpen,
  onClose,
  sesiId,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUBMITTED' | 'IN_PROGRESS' | 'NOT_STARTED'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedParticipant, setSelectedParticipant] = useState<BkMonitoringParticipant | null>(null);
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.sesiMonitoring(sesiId || ''),
    queryFn: () => bkAsesmenDigitalApi.getSesiMonitoring(sesiId!),
    enabled: isOpen && Boolean(sesiId),
    refetchInterval: isOpen ? 15000 : false,
  });

  const monitor = data?.data;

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
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mereset pengerjaan');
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
                      {monitor.analytics.dominant_distribution.slice(0, 6).map((item) => (
                        <div key={item.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-300 truncate pr-2">{item.label}</span>
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                              {item.count} siswa ({item.pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${item.pct}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      <BarChart3 className="w-4 h-4 text-emerald-600" /> Rata-rata Skor Per Dimensi
                    </div>
                    <div className="space-y-2">
                      {monitor.analytics.dimension_averages.map((dim) => (
                        <div key={dim.kode} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-300 truncate pr-2">{dim.label}</span>
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                              {dim.avg_pct}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${dim.avg_pct}%` }} />
                          </div>
                        </div>
                      ))}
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
                              <span className="font-semibold text-slate-700 dark:text-slate-300 line-clamp-2">
                                {p.hasil_ringkas || '-'}
                              </span>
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
        {selectedParticipant?.skor_detail_json && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
              <span className="text-[10px] font-bold uppercase text-indigo-600 block">Kesimpulan</span>
              <div className="text-sm font-black text-indigo-950 dark:text-indigo-100 mt-0.5">
                {selectedParticipant.hasil_ringkas}
              </div>
            </div>

            <div className="space-y-2">
              {selectedParticipant.skor_detail_json.dimensions.map((d) => (
                <div key={d.kode} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold">{d.label}</span>
                    <span className="font-mono font-bold">{d.pct}% ({d.score}/{d.max_score})</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-600" style={{ width: `${d.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold block mb-1 text-slate-800 dark:text-white">Rekomendasi Layanan BK:</span>
              {selectedParticipant.skor_detail_json.recommendation}
            </div>

            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setSelectedParticipant(null)}>Tutup</Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
