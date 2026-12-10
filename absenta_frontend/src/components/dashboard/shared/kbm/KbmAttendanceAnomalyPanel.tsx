import React, { useMemo, useState, lazy, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardEdit,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  UserX,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  getKbmAttendanceAnomaliesApi,
  KbmAnomalyScope,
  KbmAnomalyType,
  KbmAttendanceAnomalyItem,
  sendKbmReminderApi,
} from '../../../../api/attendanceGerbang.api';
import { Button } from '../../../ui';
import { Modal } from '../../../ui/Modal';
import { cn } from '../../../../lib/utils';

const SesiAttendanceList = lazy(() =>
  import('../../../attendance/sesi/SesiAttendanceList').then((m) => ({
    default: m.SesiAttendanceList,
  }))
);

type TypeFilter = 'ALL' | KbmAnomalyType;
type PeriodScopeOption = {
  id: Exclude<KbmAnomalyScope, 'custom'>;
  label: string;
  daysBack: number;
};

const PERIOD_SCOPE_OPTIONS: PeriodScopeOption[] = [
  { id: '7d', label: '7 Hari', daysBack: 7 },
  { id: '14d', label: '14 Hari', daysBack: 14 },
  { id: '30d', label: '30 Hari', daysBack: 30 },
  { id: 'semester', label: '1 Semester', daysBack: 180 },
  { id: 'year', label: '1 Tahun', daysBack: 365 },
];

export interface KbmAttendanceAnomalyPanelProps {
  tahunPelajaranId?: string;
  semesterId?: string;
}

export const KbmAttendanceAnomalyPanel: React.FC<KbmAttendanceAnomalyPanelProps> = React.memo(({
  tahunPelajaranId,
  semesterId,
}) => {
  const queryClient = useQueryClient();
  const [periodScope, setPeriodScope] = useState<Exclude<KbmAnomalyScope, 'custom'>>('14d');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedAnomaly, setSelectedAnomaly] = useState<KbmAttendanceAnomalyItem | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const selectedPeriodOption = useMemo(
    () => PERIOD_SCOPE_OPTIONS.find((o) => o.id === periodScope) || PERIOD_SCOPE_OPTIONS[1],
    [periodScope]
  );

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['kbm-attendance-anomalies', periodScope, semesterId || 'active', tahunPelajaranId || 'active'],
    queryFn: () =>
      getKbmAttendanceAnomaliesApi({
        scope: periodScope,
        days_back: selectedPeriodOption.daysBack,
        ...(semesterId ? { semester_id: semesterId } : {}),
        ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
        limit: periodScope === 'semester' || periodScope === 'year' ? 300 : 100,
      }),
    staleTime: 60 * 1000,
  });

  const summary = res?.data?.summary ?? {
    total: 0,
    mass_alpa: 0,
    empty_student_log: 0,
    cross_check_conflict: 0,
    days_back: selectedPeriodOption.daysBack,
    scope: periodScope,
    period_label: selectedPeriodOption.label,
  };
  const resolvedPeriodLabel = summary.period_label || selectedPeriodOption.label;

  const filteredItems = useMemo(() => {
    const rawItems = res?.data?.items ?? [];
    const q = searchTerm.trim().toLowerCase();
    const out: KbmAttendanceAnomalyItem[] = [];
    for (const item of rawItems) {
      if (typeFilter !== 'ALL' && item.anomaly_type !== typeFilter) {
        continue;
      }
      if (q) {
        const hay = `${item.guru_nama} ${item.kelas_nama} ${item.mapel_label} ${item.reason_short}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push(item);
    }
    return out;
  }, [res?.data?.items, typeFilter, searchTerm]);

  const handleSendWaReminder = async (item: KbmAttendanceAnomalyItem) => {
    try {
      setSendingId(item.sesi_id);
      const resp = await sendKbmReminderApi(item.sesi_id, { method: 'AUTO' });
      if (resp?.personal_wa_link) {
        window.open(resp.personal_wa_link, '_blank', 'noopener,noreferrer');
      }
      toast.success(`Pengingat presensi untuk ${item.guru_nama} diproses.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim pengingat WhatsApp';
      toast.error(msg);
    } finally {
      setSendingId(null);
    }
  };

  const handleCloseEditModal = () => {
    setSelectedAnomaly(null);
    queryClient.invalidateQueries({ queryKey: ['kbm-attendance-anomalies'] });
    queryClient.invalidateQueries({ queryKey: ['kbm-attendance-anomalies-count'] });
  };

  const formatTanggal = (iso: string, waktuMulai: string | null, slotKbm: number | null) => {
    try {
      const d = new Date(iso);
      const dateStr = d.toLocaleDateString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      if (waktuMulai) {
        const t = new Date(waktuMulai).toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        });
        return `${dateStr} • ${t}`;
      }
      if (slotKbm) return `${dateStr} • Jam ke-${slotKbm}`;
      return dateStr;
    } catch {
      return iso;
    }
  };

  const renderTypeBadge = (type: KbmAnomalyType) => {
    if (type === 'CROSS_CHECK_CONFLICT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
          <ShieldAlert className="w-3 h-3" />
          Konflik Gerbang
        </span>
      );
    }
    if (type === 'MASS_ALPA') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
          <UserX className="w-3 h-3" />
          Alpa Massal
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
        <AlertTriangle className="w-3 h-3" />
        0 Log Siswa
      </span>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 space-y-3 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 shrink-0">
              <AlertTriangle size={16} />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
                Radar Anomali Presensi KBM
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sesi KBM selesai di mana guru hadir/membuka kelas, namun siswa terlewat diabsensi sehingga berisiko tercatat Alpa.
                {resolvedPeriodLabel && (
                  <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Cakupan: {resolvedPeriodLabel}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {PERIOD_SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodScope(opt.id)}
                className={cn(
                  'px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap',
                  periodScope === opt.id
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                )}
              >
                {opt.label}
              </button>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="rounded-xl text-xs font-bold h-7 px-2.5 gap-1.5 cursor-pointer"
            >
              <RefreshCw size={12} className={isFetching ? 'animate-spin' : ''} />
              <span>Muat Ulang</span>
            </Button>
          </div>
        </div>

        {/* Filter Type Pills + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'ALL' as TypeFilter, label: 'Semua', count: summary.total },
              { id: 'CROSS_CHECK_CONFLICT' as TypeFilter, label: 'Konflik Gerbang', count: summary.cross_check_conflict },
              { id: 'MASS_ALPA' as TypeFilter, label: 'Alpa Massal', count: summary.mass_alpa },
              { id: 'EMPTY_STUDENT_LOG' as TypeFilter, label: '0 Log Siswa', count: summary.empty_student_log },
            ]?.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                  typeFilter === tab.id
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-md text-[10px] font-black',
                    typeFilter === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari guru, kelas, atau mapel..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 flex flex-col items-center justify-center gap-2 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
          <p className="text-xs font-semibold">Memindai anomali presensi KBM...</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 flex flex-col items-center justify-center text-center gap-2">
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Tidak Ada Anomali Presensi Ditemukan
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Seluruh sesi KBM yang selesai dalam cakupan <strong className="text-slate-700 dark:text-slate-200">{resolvedPeriodLabel}</strong> memiliki catatan presensi siswa yang wajar.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3.5">Waktu Sesi</th>
                  <th className="py-2.5 px-3.5">Guru</th>
                  <th className="py-2.5 px-3.5">Kelas &amp; Mapel</th>
                  <th className="py-2.5 px-3.5">Ringkasan Siswa</th>
                  <th className="py-2.5 px-3.5">Indikasi Anomali</th>
                  <th className="py-2.5 px-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredItems?.map((item) => (
                  <tr
                    key={item.sesi_id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-2.5 px-3.5 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-200">
                      {formatTanggal(item.tanggal, item.waktu_mulai, item.slot_kbm)}
                    </td>
                    <td className="py-2.5 px-3.5 font-bold text-slate-800 dark:text-slate-100">
                      {item.guru_nama}
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="font-bold text-slate-800 dark:text-slate-100">{item.kelas_nama}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.mapel_label}</div>
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      {item.total_siswa === 0 ? (
                        <span className="text-[11px] font-semibold text-slate-500">0 log tercatat</span>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 font-bold">
                            {item.hadir_siswa} H
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 font-bold">
                            {item.alpa_siswa} A ({item.alpa_pct}%)
                          </span>
                          <span className="text-slate-400">/ {item.total_siswa}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 max-w-xs">
                      <div className="space-y-1">
                        {renderTypeBadge(item.anomaly_type)}
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                          {item.reason_short}
                        </p>
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedAnomaly(item)}
                          className="h-7 px-2.5 rounded-lg text-[11px] font-bold border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/40 gap-1 cursor-pointer"
                        >
                          <ClipboardEdit size={12} />
                          <span>Koreksi Presensi</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={sendingId === item.sesi_id}
                          onClick={() => handleSendWaReminder(item)}
                          className="h-7 px-2.5 rounded-lg text-[11px] font-bold border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40 gap-1 cursor-pointer"
                          title="Kirim pengingat WhatsApp ke guru pengampu"
                        >
                          {sendingId === item.sesi_id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <MessageSquare size={12} />
                          )}
                          <span>Ingatkan WA</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Koreksi Presensi Sesi KBM */}
      {selectedAnomaly && (
        <Modal
          isOpen={!!selectedAnomaly}
          onClose={handleCloseEditModal}
          title={`Koreksi Presensi: ${selectedAnomaly.kelas_nama} • ${selectedAnomaly.mapel_label}`}
        >
          <Suspense
            fallback={
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              </div>
            }
          >
            <SesiAttendanceList
              sesiId={selectedAnomaly.sesi_id}
              sesi={{
                id: selectedAnomaly.sesi_id,
                kelas_nama: selectedAnomaly.kelas_nama,
                mapel_nama: selectedAnomaly.mapel_label,
                tanggal: selectedAnomaly.tanggal,
              }}
            />
          </Suspense>
        </Modal>
      )}
    </div>
  );
});

KbmAttendanceAnomalyPanel.displayName = 'KbmAttendanceAnomalyPanel';
