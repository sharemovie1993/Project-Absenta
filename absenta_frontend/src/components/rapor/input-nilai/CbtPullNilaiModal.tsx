import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  DownloadCloud,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { cbtApi } from '@/api/cbt.api';
import type { StudentScoreItem } from '@/types/inputNilai.types';

export type PullTargetSlot =
  | 'sumatif_1'
  | 'sumatif_2'
  | 'sumatif_3'
  | 'sumatif_4'
  | 'sumatif_akhir';

const SLOT_OPTIONS: Array<{ key: PullTargetSlot; label: string }> = [
  { key: 'sumatif_1', label: 'SUM 1' },
  { key: 'sumatif_2', label: 'SUM 2' },
  { key: 'sumatif_3', label: 'SUM 3' },
  { key: 'sumatif_4', label: 'SUM 4' },
  { key: 'sumatif_akhir', label: 'SUM AKHIR (SAS/PSAS)' },
];

export interface CbtPullNilaiModalProps {
  isOpen: boolean;
  onClose: () => void;
  kelasId: string;
  mapelId: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasNama?: string;
  mapelNama?: string;
  kkmThreshold?: number;
  scores: StudentScoreItem[];
  onApplyScores: (updatedScores: StudentScoreItem[]) => void;
}

export const CbtPullNilaiModal: React.FC<CbtPullNilaiModalProps> = ({
  isOpen,
  onClose,
  kelasId,
  mapelId,
  tahunPelajaranId,
  semesterId,
  kelasNama,
  mapelNama,
  kkmThreshold: initialKkmThreshold = 75,
  scores,
  onApplyScores,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [targetSlot, setTargetSlot] = useState<PullTargetSlot>('sumatif_akhir');
  const [roundInteger, setRoundInteger] = useState<boolean>(true);
  const [overwriteExisting, setOverwriteExisting] = useState<boolean>(true);
  const [onlyPassedScores, setOnlyPassedScores] = useState<boolean>(true);
  const [kktpThreshold, setKktpThreshold] = useState<number>(initialKkmThreshold || 75);

  useEffect(() => {
    if (isOpen) {
      setKktpThreshold(initialKkmThreshold || 75);
    }
  }, [isOpen, initialKkmThreshold]);

  const { data: sessions = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['cbt-for-rapor-pull', kelasId, mapelId, tahunPelajaranId, semesterId],
    queryFn: () =>
      cbtApi.getSessionsForRaporPull({
        kelas_id: kelasId,
        mapel_id: mapelId,
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
      }),
    enabled: isOpen && Boolean(kelasId) && Boolean(mapelId),
    staleTime: 15 * 1000,
  });

  useEffect(() => {
    if (!isOpen) return;
    if (sessions.length > 0 && !sessions.some((s) => s.id === selectedSessionId)) {
      const firstWithFinished = sessions.find((s) => s.finished_count > 0) || sessions[0];
      setSelectedSessionId(firstWithFinished.id);
    }
  }, [isOpen, sessions, selectedSessionId]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );

  const cbtScoreMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedSession) return map;
    for (const sc of selectedSession.scores) {
      const val = roundInteger
        ? Math.round(Number(sc.nilai_akhir ?? 0))
        : Math.round(Number(sc.nilai_akhir ?? 0) * 100) / 100;
      map.set(sc.siswa_id, val);
    }
    return map;
  }, [selectedSession, roundInteger]);

  const previewRows = useMemo(() => {
    return (scores ?? []).map((st) => {
      const currentRaw = st[targetSlot];
      const hasCurrent = currentRaw !== null && currentRaw !== undefined && currentRaw !== '';
      const cbtVal = cbtScoreMap.get(st.siswa_id);
      const hasCbt = cbtVal !== undefined;
      const isBelowKktp = hasCbt && cbtVal < kktpThreshold;
      const skippedByKktp = onlyPassedScores && isBelowKktp;
      const willApply = hasCbt && !skippedByKktp && (overwriteExisting || !hasCurrent);
      return {
        siswa_id: st.siswa_id,
        nama: st.nama || '-',
        nis: st.nis || '-',
        currentVal: hasCurrent ? Number(currentRaw) : null,
        cbtVal: hasCbt ? cbtVal : null,
        isBelowKktp,
        skippedByKktp,
        willApply,
      };
    });
  }, [scores, targetSlot, cbtScoreMap, overwriteExisting, onlyPassedScores, kktpThreshold]);

  const applyCount = useMemo(
    () => previewRows.filter((r) => r.willApply).length,
    [previewRows]
  );

  const skippedKktpCount = useMemo(
    () => previewRows.filter((r) => r.skippedByKktp).length,
    [previewRows]
  );

  if (!isOpen) return null;

  const handleApplyToGrid = () => {
    if (!selectedSession || applyCount === 0) {
      toast.info('Tidak ada nilai CBT baru yang dapat ditarik ke grid.');
      return;
    }

    const updated = (scores ?? []).map((st) => {
      const cbtVal = cbtScoreMap.get(st.siswa_id);
      if (cbtVal === undefined) return st;
      if (onlyPassedScores && cbtVal < kktpThreshold) return st;
      const currentRaw = st[targetSlot];
      const hasCurrent = currentRaw !== null && currentRaw !== undefined && currentRaw !== '';
      if (!overwriteExisting && hasCurrent) return st;
      return {
        ...st,
        [targetSlot]: cbtVal,
      };
    });

    onApplyScores(updated);
    const slotLabel = SLOT_OPTIONS.find((s) => s.key === targetSlot)?.label || targetSlot;
    toast.success(
      `${applyCount} nilai CBT berhasil ditarik ke kolom ${slotLabel}. Periksa lalu klik "Simpan" untuk menyimpan ke database!`
    );
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <DownloadCloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Tarik Nilai Hasil Ujian CBT ke Grid Rapor
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {kelasNama || 'Kelas'} • {mapelNama || 'Mata Pelajaran'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 gap-2 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            <span className="text-xs font-medium">Mencari sesi ujian CBT untuk kelas &amp; mapel ini...</span>
          </div>
        ) : isError ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
            <AlertCircle className="w-8 h-8 text-rose-500" />
            <p className="text-xs font-medium">Gagal memuat daftar sesi CBT.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
              Coba Lagi
            </Button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center gap-2 text-slate-500">
            <AlertCircle className="w-9 h-9 text-amber-500 opacity-80" />
            <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              Belum Ada Sesi Ujian CBT untuk Kelas &amp; Mapel Ini
            </h4>
            <p className="text-xs text-slate-500 max-w-md">
              Pastikan jadwal CBT sudah dibuat untuk mata pelajaran <strong>{mapelNama}</strong> pada kelas{' '}
              <strong>{kelasNama}</strong> di periode akademik ini dan siswa sudah menyelesaikan ujian.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Configuration Controls */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/60 space-y-3 shrink-0">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    1. Pilih Sesi Ujian CBT Sumber
                  </label>
                  <select
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="w-full h-9 px-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold text-slate-900 dark:text-white"
                  >
                    {sessions.map((s) => {
                      const tgl = new Date(s.tanggal_mulai).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      });
                      return (
                        <option key={s.id} value={s.id}>
                          {s.is_remedial ? '[REMEDIAL] ' : ''}
                          {s.nama_sesi} • {tgl} ({s.finished_count} selesai)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    2. Pilih Kolom Tujuan di Grid Nilai
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {SLOT_OPTIONS.map((slot) => (
                      <button
                        key={slot.key}
                        type="button"
                        onClick={() => setTargetSlot(slot.key)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          targetSlot === slot.key
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={roundInteger}
                      onChange={(e) => setRoundInteger(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Bulatkan ke bilangan bulat
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Timpa nilai yang sudah terisi di grid
                  </label>
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70">
                    <label className="flex items-center gap-1.5 cursor-pointer font-bold text-emerald-800 dark:text-emerald-300">
                      <input
                        type="checkbox"
                        checked={onlyPassedScores}
                        onChange={(e) => setOnlyPassedScores(e.target.checked)}
                        className="rounded border-emerald-400 text-emerald-600"
                      />
                      Hanya Nilai Tuntas (≥ KKTP
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={kktpThreshold}
                      onChange={(e) => setKktpThreshold(Math.max(1, Math.min(100, Number(e.target.value) || 75)))}
                      className="w-12 h-6 px-1.5 text-center text-[11px] font-bold rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200"
                    />
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">)</span>
                  </div>
                </div>

                {selectedSession && (
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                    <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                    <span>
                      <strong>{selectedSession.finished_count}</strong> siswa selesai CBT •{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">{applyCount}</strong> siap ditarik
                      {skippedKktpCount > 0 && (
                        <>
                          {' '}•{' '}
                          <strong className="text-rose-600 dark:text-rose-400">{skippedKktpCount}</strong> belum tuntas dilewati
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Preview Table */}
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 z-10">
                  <tr>
                    <th className="py-2 px-3 text-center w-10">No</th>
                    <th className="py-2 px-3">Siswa</th>
                    <th className="py-2 px-3 text-center">Di Grid Saat Ini</th>
                    <th className="py-2 px-3 text-center w-8" />
                    <th className="py-2 px-3 text-center">Nilai CBT</th>
                    <th className="py-2 px-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewRows.map((row, idx) => (
                    <tr key={row.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">{row.nama}</div>
                        <div className="text-[10.5px] font-mono text-slate-400">{row.nis}</div>
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-600 dark:text-slate-300">
                        {row.currentVal !== null ? row.currentVal : <span className="text-slate-400 font-sans font-normal">—</span>}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-400">
                        <ArrowRight className="w-3.5 h-3.5 mx-auto" />
                      </td>
                      <td
                        className={`py-2 px-3 text-center font-mono font-black ${
                          row.isBelowKktp
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {row.cbtVal !== null ? row.cbtVal : <span className="text-slate-400 font-sans font-normal text-[11px]">Belum selesai</span>}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {row.willApply ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" /> Akan Diisi
                          </span>
                        ) : row.skippedByKktp ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                            Dilewati (&lt; KKTP {kktpThreshold})
                          </span>
                        ) : row.cbtVal !== null ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                            Dilewati (Sudah Terisi)
                          </span>
                        ) : (
                          <span className="text-[10.5px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>Nilai ditarik ke grid terlebih dahulu agar bisa ditinjau sebelum klik Simpan.</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={onClose} className="rounded-xl text-xs">
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={applyCount === 0}
              onClick={handleApplyToGrid}
              className="rounded-xl text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              <span>Tarik ke Grid ({applyCount} Siswa)</span>
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
