import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import toast from 'react-hot-toast';
import useConfirm from '@/hooks/useConfirm';
import {
  Plus,
  Play,
  Square,
  Monitor,
  Edit2,
  Trash2,
  KeyRound,
  Copy,
  CheckCircle2,
  Clock,
  Users,
  Eye,
  EyeOff,
  Laptop,
} from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  bkAsesmenDigitalQueryKeys,
  type BkAsesmenSesi,
} from '@/api/bkAsesmenDigital.api';
import { BkSessionFormModal } from './BkSessionFormModal';
import { BkSessionMonitorModal } from './BkSessionMonitorModal';

interface KelasOption {
  id: string;
  nama_kelas: string;
}

interface BkDigitalSessionTabProps {
  classes: KelasOption[];
  sessionFormOpen: boolean;
  setSessionFormOpen: (v: boolean) => void;
  defaultInstrumenId: string | null;
  setDefaultInstrumenId: (v: string | null) => void;
}

export const BkDigitalSessionTab: React.FC<BkDigitalSessionTabProps> = ({
  classes,
  sessionFormOpen,
  setSessionFormOpen,
  defaultInstrumenId,
  setDefaultInstrumenId,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT' | 'CLOSED'>('ALL');
  const [editingSesi, setEditingSesi] = useState<BkAsesmenSesi | null>(null);
  const [monitoringSesiId, setMonitoringSesiId] = useState<string | null>(null);
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const { data: instrumenRes } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.instrumen(),
    queryFn: () => bkAsesmenDigitalApi.listInstrumen(false),
    staleTime: 2 * 60 * 1000,
  });
  const instruments = instrumenRes?.data || [];

  const { data: sesiRes, isLoading, refetch } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.sesiList({ status: statusFilter }),
    queryFn: () => bkAsesmenDigitalApi.listSesi({ status: statusFilter }),
    staleTime: 30 * 1000,
  });
  const sessions = useMemo(() => sesiRes?.data || [], [sesiRes?.data]);

  const kpis = useMemo(() => {
    const activeCount = sessions.filter((s) => s.status === 'ACTIVE').length;
    const totalSubmitted = sessions.reduce((sum, s) => sum + (s.stats?.submitted_count || 0), 0);
    const totalInProgress = sessions.reduce((sum, s) => sum + (s.stats?.in_progress_count || 0), 0);
    return { total: sessions.length, activeCount, totalSubmitted, totalInProgress };
  }, [sessions]);

  const handleToggleStatus = async (sesi: BkAsesmenSesi, nextStatus: 'ACTIVE' | 'CLOSED') => {
    try {
      await bkAsesmenDigitalApi.updateSesi(sesi.id, { status: nextStatus });
      toast.success(
        nextStatus === 'ACTIVE'
          ? `Sesi "${sesi.judul}" sekarang AKTIF di Dashboard Siswa`
          : `Sesi "${sesi.judul}" telah ditutup`
      );
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah status sesi');
    }
  };

  const handleDelete = async (sesi: BkAsesmenSesi) => {
    const ok = await confirm({
      title: 'Hapus Sesi Asesmen Digital?',
      message: `Sesi "${sesi.judul}" beserta progres pengerjaan siswa pada sesi ini akan dihapus. Hasil yang sudah tersinkron di Rekap Asesmen tetap tersimpan.`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (!ok) return;

    try {
      await bkAsesmenDigitalApi.deleteSesi(sesi.id);
      toast.success('Sesi asesmen berhasil dihapus');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menghapus sesi');
    }
  };

  const handleCopyToken = (token: string) => {
    navigator.clipboard?.writeText(token);
    toast.success(`Token "${token}" disalin`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
            <Laptop className="w-4 h-4 text-indigo-600" />
            Pelaksanaan Asesmen Digital (Mode CBT BK)
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Jadwalkan asesmen online untuk siswa. Jawaban auto-save, skor &amp; interpretasi otomatis masuk ke Rekap Hasil Asesmen.
          </p>
        </div>

        <Button
          variant="toolbarPrimary"
          size="toolbar"
          onClick={() => {
            setEditingSesi(null);
            setDefaultInstrumenId(null);
            setSessionFormOpen(true);
          }}
        >
          <Plus className="w-3.5 h-3.5 mr-1" /> Jadwalkan Sesi Digital
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Total Sesi</span>
            <span className="text-xl font-black font-mono text-slate-800 dark:text-white">{kpis.total}</span>
          </div>
          <Laptop className="w-5 h-5 text-slate-400" />
        </div>
        <div className="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">Sesi Aktif</span>
            <span className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300">{kpis.activeCount}</span>
          </div>
          <Play className="w-5 h-5 text-emerald-500" />
        </div>
        <div className="p-3.5 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-900/40 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">Respon Selesai</span>
            <span className="text-xl font-black font-mono text-indigo-700 dark:text-indigo-300">{kpis.totalSubmitted}</span>
          </div>
          <CheckCircle2 className="w-5 h-5 text-indigo-500" />
        </div>
        <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">Sedang Mengisi</span>
            <span className="text-xl font-black font-mono text-amber-700 dark:text-amber-300">{kpis.totalInProgress}</span>
          </div>
          <Clock className="w-5 h-5 text-amber-500" />
        </div>
      </div>

      {/* Filter Status */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {([
          { id: 'ALL', label: 'Semua Sesi' },
          { id: 'ACTIVE', label: 'Aktif' },
          { id: 'DRAFT', label: 'Draft' },
          { id: 'CLOSED', label: 'Ditutup' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              statusFilter === tab.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Daftar Sesi */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Memuat daftar sesi asesmen digital...</div>
      ) : sessions.length === 0 ? (
        <Card className="p-8 text-center rounded-2xl border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <Laptop className="w-8 h-8 text-indigo-500/50 mx-auto" />
          <h5 className="text-sm font-extrabold text-slate-800 dark:text-white">
            Belum Ada Sesi Asesmen Digital
          </h5>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Mulai jadwalkan asesmen online seperti Gaya Belajar (V-A-K), AKPD, RIASEC, atau DCM agar siswa dapat langsung mengisi di Dashboard Siswa.
          </p>
          <Button
            size="sm"
            onClick={() => {
              setEditingSesi(null);
              setDefaultInstrumenId(null);
              setSessionFormOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> Jadwalkan Sekarang
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {sessions.map((sesi) => {
            const totalTarget = sesi.stats?.total_target || 0;
            const submitted = sesi.stats?.submitted_count || 0;
            const progressPct = totalTarget > 0 ? Math.min(100, Math.round((submitted / totalTarget) * 100)) : 0;

            return (
              <Card
                key={sesi.id}
                className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {sesi.status === 'ACTIVE' ? (
                        <Badge variant="success" className="text-[10px] font-black">AKTIF</Badge>
                      ) : sesi.status === 'DRAFT' ? (
                        <Badge variant="warning" className="text-[10px] font-black">DRAFT</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] font-black text-slate-500">DITUTUP</Badge>
                      )}
                      <Badge variant="outline" className="text-[10px] font-bold text-indigo-600 border-indigo-200">
                        {sesi.Instrumen?.singkatan || sesi.Instrumen?.nama}
                      </Badge>
                      {sesi.durasi_menit && (
                        <span className="text-[10px] font-bold text-slate-500 flex items-center gap-0.5">
                          <Clock className="w-3 h-3" /> {sesi.durasi_menit} mnt
                        </span>
                      )}
                    </div>

                    {sesi.wajib_token && sesi.token_sesi && (
                      <button
                        type="button"
                        onClick={() => handleCopyToken(sesi.token_sesi!)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[10px] font-mono font-black tracking-wider cursor-pointer hover:bg-amber-100"
                        title="Klik untuk menyalin token sesi"
                      >
                        <KeyRound className="w-3 h-3" /> {sesi.token_sesi} <Copy className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>

                  <div>
                    <h5 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                      {sesi.judul}
                    </h5>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {sesi.target_type === 'ALL'
                          ? 'Seluruh Siswa Aktif'
                          : sesi.target_type === 'KELAS'
                          ? `${sesi.target_kelas_names?.slice(0, 3).join(', ')}${(sesi.target_kelas_names?.length || 0) > 3 ? ` +${(sesi.target_kelas_names?.length || 0) - 3} kelas` : ''}`
                          : `${sesi.target_siswa_ids?.length || 0} Siswa Terpilih`}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {sesi.show_result_to_student ? (
                          <><Eye className="w-3.5 h-3.5 text-emerald-500" /> Hasil tampil ke siswa</>
                        ) : (
                          <><EyeOff className="w-3.5 h-3.5 text-slate-400" /> Rahasia khusus BK</>
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Progress Partisipasi */}
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Partisipasi Selesai: <strong className="font-mono">{submitted}/{totalTarget}</strong> siswa ({progressPct}%)
                      </span>
                      {(sesi.stats?.in_progress_count || 0) > 0 && (
                        <span className="text-amber-600 font-bold">
                          {sesi.stats?.in_progress_count} sedang mengisi
                        </span>
                      )}
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progressPct}%` }} />
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                  <div className="flex items-center gap-1">
                    {sesi.status !== 'ACTIVE' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleToggleStatus(sesi, 'ACTIVE')}
                        className="h-7 px-2 text-xs text-emerald-600 font-bold"
                      >
                        <Play className="w-3.5 h-3.5 mr-1" /> Aktifkan
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleToggleStatus(sesi, 'CLOSED')}
                        className="h-7 px-2 text-xs text-amber-600 font-bold"
                      >
                        <Square className="w-3 h-3 mr-1" /> Tutup
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingSesi(sesi);
                        setSessionFormOpen(true);
                      }}
                      className="h-7 px-2 text-xs text-slate-600"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDelete(sesi)}
                      className="h-7 px-2 text-xs text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  <Button
                    size="sm"
                    onClick={() => setMonitoringSesiId(sesi.id)}
                    className="h-8 px-3 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl"
                  >
                    <Monitor className="w-3.5 h-3.5 mr-1.5" /> Monitoring &amp; Hasil
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <BkSessionFormModal
        isOpen={sessionFormOpen}
        onClose={() => {
          setSessionFormOpen(false);
          setEditingSesi(null);
          setDefaultInstrumenId(null);
        }}
        onSuccess={() => {
          refetch();
          queryClient.invalidateQueries({ queryKey: bkAsesmenDigitalQueryKeys.all });
        }}
        instruments={instruments}
        classes={classes}
        editingSesi={editingSesi}
        defaultInstrumenId={defaultInstrumenId}
      />

      <BkSessionMonitorModal
        isOpen={Boolean(monitoringSesiId)}
        onClose={() => setMonitoringSesiId(null)}
        sesiId={monitoringSesiId}
      />
    </div>
  );
};
