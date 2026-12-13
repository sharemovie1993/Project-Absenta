import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Printer,
  Search,
  MessageCircle,
  UserCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import { useAuthStore } from '@/store/authStore';

export interface ClassReadinessSummaryRow {
  kelas_id: string;
  nama_kelas: string;
  tingkat: number | null;
  jurusan_nama: string | null;
  wali_kelas: { guru_id: string; nama_guru: string; no_hp: string | null } | null;
  is_ready_to_print: boolean;
  is_historical_archive: boolean;
  gates_ok: number;
  gates_total: number;
  pending_gates: Array<{
    key: string;
    label: string;
    detail?: string;
    pending_items: Array<{ id: string; label: string; detail?: string }>;
  }>;
}

interface Props {
  classes: ClassReadinessSummaryRow[];
  isLoading?: boolean;
  onOpenCetakRapor?: (kelasId: string) => void;
}

export const ClassPrintReadinessTable: React.FC<Props> = ({
  classes = [],
  isLoading = false,
  onOpenCetakRapor,
}) => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CLEAR' | 'PENDING'>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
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
    return classes.filter((c) => {
      if (statusFilter === 'CLEAR' && !c.is_ready_to_print) return false;
      if (statusFilter === 'PENDING' && c.is_ready_to_print) return false;
      if (!q) return true;
      return (
        c.nama_kelas.toLowerCase().includes(q) ||
        (c.jurusan_nama || '').toLowerCase().includes(q) ||
        (c.wali_kelas?.nama_guru || '').toLowerCase().includes(q)
      );
    });
  }, [classes, search, statusFilter]);

  const handleOpenColekWali = (row: ClassReadinessSummaryRow, e: React.MouseEvent) => {
    e.stopPropagation();
    const senderName = user?.full_name || (user as any)?.nama || 'Tim Kurikulum';
    const pendingLines = row.pending_gates.map(
      (g, i) => `${i + 1}. *${g.label}*${g.detail ? ` (${g.detail})` : ''}`
    );
    const msg = [
      `Assalamu'alaikum / Salam hormat, Bapak/Ibu *${row.wali_kelas?.nama_guru || 'Wali Kelas'}*.`,
      ``,
      `Mengingatkan kesiapan cetak rapor kelas *${row.nama_kelas}* (${row.gates_ok}/${row.gates_total} syarat selesai):`,
      ...pendingLines,
      ``,
      `Mohon bantuannya segera menindaklanjuti agar rapor kelas ${row.nama_kelas} berstatus *CLEAR / Siap Cetak*.`,
      ``,
      `Terima kasih.`,
      `— ${senderName}`,
    ].join('\n');

    setWaModal({
      isOpen: true,
      title: `Ingatkan Wali Kelas ${row.nama_kelas}`,
      subtitle: `${row.wali_kelas?.nama_guru || 'Wali Kelas'} • ${row.gates_ok}/${row.gates_total} syarat selesai`,
      defaultMessage: msg,
      defaultRecipientTarget: row.wali_kelas?.no_hp || undefined,
      defaultRecipientLabel: row.wali_kelas?.nama_guru || undefined,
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
            placeholder="Cari kelas, jurusan, atau wali kelas..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500/40"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {([
            { id: 'ALL', label: `Semua (${classes.length})` },
            { id: 'CLEAR', label: `Clear (${classes.filter((c) => c.is_ready_to_print).length})` },
            { id: 'PENDING', label: `Belum Clear (${classes.filter((c) => !c.is_ready_to_print).length})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                statusFilter === tab.id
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
        <div className="p-8 text-center text-xs text-slate-400">Memeriksa kesiapan cetak rapor seluruh kelas...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">Tidak ada kelas yang cocok dengan filter.</div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((row) => {
            const isExpanded = expandedId === row.kelas_id;
            return (
              <div key={row.kelas_id} className="bg-white dark:bg-slate-950">
                <div
                  onClick={() => setExpandedId(isExpanded ? null : row.kelas_id)}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/50 cursor-pointer transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    {row.is_ready_to_print ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                          {row.nama_kelas}
                        </span>
                        {row.jurusan_nama && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {row.jurusan_nama}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            row.is_ready_to_print
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {row.is_ready_to_print ? 'CLEAR • BOLEH PRINT' : `BELUM CLEAR (${row.gates_ok}/${row.gates_total})`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        <UserCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>Wali Kelas: {row.wali_kelas?.nama_guru || 'Belum Ditetapkan'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!row.is_ready_to_print && row.wali_kelas && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={(e) => handleOpenColekWali(row, e)}
                        className="h-7 px-2.5 text-[11px] font-bold rounded-lg text-emerald-700 border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3 h-3 mr-1" />
                        Colek WA
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onOpenCetakRapor) {
                          onOpenCetakRapor(row.kelas_id);
                        } else {
                          navigate(`/rapor/cetak?kelas_id=${row.kelas_id}`);
                        }
                      }}
                      className="h-7 px-2.5 text-[11px] font-bold rounded-lg"
                    >
                      <Printer className="w-3 h-3 mr-1" />
                      Cetak Rapor
                    </Button>
                    {row.pending_gates.length > 0 && (
                      <span className="p-1 text-slate-400">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    )}
                  </div>
                </div>

                {isExpanded && row.pending_gates.length > 0 && (
                  <div className="px-4 pb-3 pt-1 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Syarat yang masih tertahan:
                    </div>
                    {row.pending_gates.map((g) => (
                      <div
                        key={g.key}
                        className="rounded-lg border border-amber-200/70 dark:border-amber-800/50 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                      >
                        <div className="font-bold text-amber-800 dark:text-amber-300">
                          {g.label} {g.detail ? <span className="font-normal text-slate-500">({g.detail})</span> : null}
                        </div>
                        {g.pending_items.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400 list-disc list-inside">
                            {g.pending_items.slice(0, 6).map((pi) => (
                              <li key={pi.id}>
                                {pi.label} {pi.detail ? `(${pi.detail})` : ''}
                              </li>
                            ))}
                            {g.pending_items.length > 6 && (
                              <li>...dan {g.pending_items.length - 6} item lainnya</li>
                            )}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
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
