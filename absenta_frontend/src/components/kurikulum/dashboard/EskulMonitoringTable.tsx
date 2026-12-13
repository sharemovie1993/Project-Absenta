import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  Unlock,
  Search,
  MessageCircle,
  Users,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import { useAuthStore } from '@/store/authStore';
import { raporApi } from '@/api/rapor.api';

export interface EskulProgressRow {
  jenis_kegiatan_id: string;
  nama_eskul: string;
  pembina_list: Array<{ nama_guru: string; no_hp: string | null }>;
  total_anggota: number;
  graded_count: number;
  percentage: number;
  is_completed: boolean;
  is_locked: boolean;
  locked_at: string | null;
  locked_by_name: string | null;
}

interface Props {
  eskuls: EskulProgressRow[];
  isLoading?: boolean;
  tahunPelajaranId?: string;
  semesterId?: string;
  onRefresh?: () => void;
}

export const EskulMonitoringTable: React.FC<Props> = ({
  eskuls = [],
  isLoading = false,
  tahunPelajaranId,
  semesterId,
  onRefresh,
}) => {
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'COMPLETED' | 'LOCKED' | 'PENDING'>('ALL');
  const [lockingId, setLockingId] = useState<string | null>(null);
  const [waModal, setWaModal] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    defaultMessage: string;
    defaultRecipientTarget?: string;
    defaultRecipientLabel?: string;
  }>({ isOpen: false, title: '', subtitle: '', defaultMessage: '' });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eskuls.filter((e) => {
      if (filterMode === 'COMPLETED' && !e.is_completed) return false;
      if (filterMode === 'LOCKED' && !e.is_locked) return false;
      if (filterMode === 'PENDING' && e.is_completed) return false;
      if (!q) return true;
      return (
        e.nama_eskul.toLowerCase().includes(q) ||
        e.pembina_list.some((p) => p.nama_guru.toLowerCase().includes(q))
      );
    });
  }, [eskuls, search, filterMode]);

  const handleToggleLock = async (row: EskulProgressRow) => {
    if (!tahunPelajaranId || !semesterId) return;
    const nextLock = !row.is_locked;
    try {
      setLockingId(row.jenis_kegiatan_id);
      await raporApi.setModuleFinalizationLock({
        module_key: 'ESKUL',
        scope_key: row.jenis_kegiatan_id,
        jenis_kegiatan_id: row.jenis_kegiatan_id,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        is_locked: nextLock,
        force_by_kurikulum: true,
        unlock_reason: nextLock ? undefined : 'Dibuka kembali oleh Tim Kurikulum dari Monitoring Rapor',
      });
      toast.success(
        nextLock
          ? `Nilai eskul ${row.nama_eskul} berhasil dikunci.`
          : `Kunci nilai eskul ${row.nama_eskul} berhasil dibuka.`
      );
      onRefresh?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memperbarui kunci nilai eskul.');
    } finally {
      setLockingId(null);
    }
  };

  const handleColekPembina = (row: EskulProgressRow) => {
    const senderName = user?.full_name || (user as any)?.nama || 'Tim Kurikulum';
    const pembina = row.pembina_list[0];
    const msg = [
      `Assalamu'alaikum / Salam hormat, Bapak/Ibu *${pembina?.nama_guru || 'Pembina Eskul'}*.`,
      ``,
      `Mengingatkan pengisian & penguncian nilai ekstrakurikuler *${row.nama_eskul}* (${row.graded_count}/${row.total_anggota} anggota terisi • ${row.percentage}%).`,
      `Mohon segera melengkapi penilaian dan mengunci nilai agar rapor siswa dapat dicetak.`,
      ``,
      `Terima kasih.`,
      `— ${senderName}`,
    ].join('\n');

    setWaModal({
      isOpen: true,
      title: `Ingatkan Pembina ${row.nama_eskul}`,
      subtitle: `${pembina?.nama_guru || 'Pembina Eskul'} • ${row.graded_count}/${row.total_anggota} anggota`,
      defaultMessage: msg,
      defaultRecipientTarget: pembina?.no_hp || undefined,
      defaultRecipientLabel: pembina?.nama_guru || undefined,
    });
  };

  return (
    <Card className="overflow-hidden border-slate-200/80 dark:border-slate-800">
      <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama eskul atau pembina..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {([
            { id: 'ALL', label: `Semua (${eskuls.length})` },
            { id: 'COMPLETED', label: `Tuntas (${eskuls.filter((e) => e.is_completed).length})` },
            { id: 'LOCKED', label: `Terkunci (${eskuls.filter((e) => e.is_locked).length})` },
            { id: 'PENDING', label: `Belum Tuntas (${eskuls.filter((e) => !e.is_completed).length})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-400">Memuat progres nilai ekstrakurikuler...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">Tidak ada ekstrakurikuler yang cocok.</div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((row) => {
            const busy = lockingId === row.jenis_kegiatan_id;
            return (
              <div
                key={row.jenis_kegiatan_id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-950"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  {row.is_locked ? (
                    <Lock className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : row.is_completed ? (
                    <CheckCircle2 className="w-5 h-5 text-sky-500 shrink-0" />
                  ) : (
                    <Clock className="w-5 h-5 text-amber-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {row.nama_eskul}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          row.is_completed
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {row.graded_count}/{row.total_anggota} Anggota ({row.percentage}%)
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          row.is_locked
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {row.is_locked ? 'TERKUNCI' : 'BELUM DIKUNCI'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span>
                        Pembina:{' '}
                        {row.pembina_list.length > 0
                          ? row.pembina_list.map((p) => p.nama_guru).join(', ')
                          : 'Belum Ditetapkan'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!row.is_locked && row.pembina_list.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleColekPembina(row)}
                      className="h-7 px-2.5 text-[11px] font-bold rounded-lg text-emerald-700 border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100"
                    >
                      <MessageCircle className="w-3 h-3 mr-1" />
                      Colek WA
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={row.is_locked ? 'outline' : 'default'}
                    size="sm"
                    disabled={busy}
                    onClick={() => handleToggleLock(row)}
                    className={`h-7 px-3 text-[11px] font-bold rounded-lg ${
                      row.is_locked
                        ? 'text-amber-700 border-amber-200 hover:bg-amber-50'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    }`}
                  >
                    {busy ? (
                      <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                    ) : row.is_locked ? (
                      <Unlock className="w-3 h-3 mr-1" />
                    ) : (
                      <Lock className="w-3 h-3 mr-1" />
                    )}
                    {row.is_locked ? 'Buka Kunci' : 'Kunci Nilai'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <UniversalSendWaModal
        isOpen={waModal.isOpen}
        onClose={() => setWaModal((prev) => ({ ...prev, isOpen: false }))}
        title={waModal.title}
        subtitle={waModal.subtitle}
        defaultMessage={waModal.defaultMessage}
        defaultRecipientTarget={waModal.defaultRecipientTarget}
        defaultRecipientLabel={waModal.defaultRecipientLabel}
      />
    </Card>
  );
};
