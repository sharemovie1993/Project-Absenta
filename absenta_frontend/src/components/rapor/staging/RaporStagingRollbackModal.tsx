import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  ShieldAlert,
  Users,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import type { RaporStagingRollbackReport } from '@/api/rapor.api';

export interface RaporStagingRollbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: RaporStagingRollbackReport | null;
  isLoading: boolean;
  isExecuting: boolean;
  onConfirm: (deleteOrphanStudents: boolean) => void;
}

export const RaporStagingRollbackModal: React.FC<RaporStagingRollbackModalProps> = React.memo(
  ({ isOpen, onClose, report, isLoading, isExecuting, onConfirm }) => {
    const [deleteOrphanStudents, setDeleteOrphanStudents] = useState(true);

    useEffect(() => {
      if (isOpen) {
        setDeleteOrphanStudents(true);
      }
    }, [isOpen, report?.totalOrphanStudents]);

    return (
      <Modal
        isOpen={isOpen}
        onClose={() => {
          if (!isExecuting) onClose();
        }}
        size="2xl"
        title={
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <RotateCcw size={16} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block truncate font-bold text-slate-900 dark:text-slate-100">
                Pratinjau Rollback Hasil Sync ({report?.rolledBackSheetsCount || 0} Rombel)
              </span>
              <span className="block text-[11px] font-normal text-slate-500">
                Tinjau data produksi yang akan dibersihkan sebelum mengembalikan status rombel ke Siap Sinkron (READY)
              </span>
            </div>
          </div>
        }
      >
        <div className="p-4 sm:p-6 pt-2 space-y-4 w-full max-w-full min-w-0 text-xs">
          {isLoading ? (
            <div className="p-10 text-center space-y-2.5">
              <div className="inline-block w-6 h-6 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-slate-500 font-medium">
                Menghitung nilai, catatan rapor, histori rombel, &amp; mendeteksi siswa yatim...
              </p>
            </div>
          ) : !report ? (
            <div className="p-6 text-center text-slate-500">
              Gagal memuat pratinjau rollback sinkronisasi.
            </div>
          ) : (
            <>
              {/* ── 4 Kartu Ringkasan KPI ── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/60 text-center">
                  <span className="text-[10px] text-slate-500 block">Rombel Siap Rollback</span>
                  <span className="text-base font-black text-slate-900 dark:text-slate-100">
                    {report.rolledBackSheetsCount}
                  </span>
                </div>
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/30 rounded-xl border border-rose-200/80 dark:border-rose-800/60 text-center">
                  <span className="text-[10px] text-rose-700 dark:text-rose-400 block font-medium">
                    Nilai Rapor (NilaiSiswa)
                  </span>
                  <span className="text-base font-black text-rose-600 dark:text-rose-300">
                    {report.totalNilai.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200/80 dark:border-amber-800/60 text-center">
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 block font-medium">
                    Rapor &amp; Histori Kelas
                  </span>
                  <span className="text-base font-black text-amber-700 dark:text-amber-300">
                    {report.totalRapor} / {report.totalSiswaAkademik}
                  </span>
                </div>
                <div className="p-2.5 bg-violet-50 dark:bg-violet-950/30 rounded-xl border border-violet-200/80 dark:border-violet-800/60 text-center">
                  <span className="text-[10px] text-violet-700 dark:text-violet-400 block font-medium">
                    Siswa Auto-Create Yatim
                  </span>
                  <span className="text-base font-black text-violet-700 dark:text-violet-300">
                    {report.totalOrphanStudents}
                  </span>
                </div>
              </div>

              {/* ── Banner Pengaman Data ── */}
              <div className="p-3 rounded-2xl border bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
                <ShieldAlert size={17} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex-1 text-[11px] leading-relaxed space-y-0.5">
                  <p className="font-bold">
                    Lembar Google Sheet di Staging Hub TIDAK dihapus (status kembali ke Siap Sinkron).
                  </p>
                  <p className="opacity-90">
                    Penghapusan nilai &amp; histori rombel hanya menyasar kelas dan semester pada daftar di bawah.
                    Siswa <strong>AKTIF</strong> tahun berjalan maupun siswa yang memiliki riwayat di tahun pelajaran lain tidak akan dihapus.
                  </p>
                </div>
              </div>

              {/* ── Panel Siswa Auto-Create Yatim ── */}
              {report.totalOrphanStudents > 0 ? (
                <div className="p-3 rounded-2xl border border-violet-200 dark:border-violet-800/60 bg-violet-50/50 dark:bg-violet-950/20 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteOrphanStudents}
                      onChange={(e) => setDeleteOrphanStudents(e.target.checked)}
                      className="rounded border-violet-400 text-violet-600 focus:ring-violet-500 w-4 h-4 mt-0.5 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-violet-950 dark:text-violet-200 block text-xs">
                        Ikut bersihkan {report.totalOrphanStudents} siswa auto-create yatim (non-aktif &amp; 0 relasi di luar batch ini)
                      </span>
                      <span className="text-[11px] text-violet-800 dark:text-violet-300 block mt-0.5">
                        Siswa di bawah tercatat belum pernah login &amp; tidak memiliki nilai/absensi di periode lain.
                      </span>
                    </div>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {report.orphanStudents?.map((st) => (
                      <div
                        key={st.id}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-violet-200/70 dark:border-violet-800/50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                            {st.nama}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            NIS: {st.nis || '-'}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className="text-[9px] shrink-0 text-violet-700 border-violet-300 bg-violet-50 dark:text-violet-300 dark:border-violet-800 dark:bg-violet-950/40"
                        >
                          {st.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                  <Info size={16} className="text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0 flex-1 text-[11px] leading-relaxed">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Users size={12} className="text-slate-500" aria-hidden="true" />
                      Tidak ada siswa auto-create yatim pada pilihan saat ini.
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Jika Anda baru memilih 1 semester (mis. <strong>Ganjil saja</strong>), siswa baru yang juga tercatat
                      di semester <strong>Genap</strong> baru akan terdeteksi yatim saat Ganjil &amp; Genap di-rollback bersamaan atau saat semester terakhirnya di-rollback.
                    </p>
                  </div>
                </div>
              )}

              {/* ── Daftar Rincian Rombel ── */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1">
                  Rincian Rombel Terdampak ({report.sheets?.length || 0})
                </div>
                <div className="max-h-[220px] overflow-y-auto space-y-1.5 pr-1">
                  {report.sheets?.map((sheet) => (
                    <div
                      key={sheet.stagingId}
                      className={cn(
                        'p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2',
                        sheet.status === 'OK'
                          ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800/70 opacity-80'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {sheet.status === 'OK' ? (
                            <CheckCircle2 size={13} className="text-amber-600 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertTriangle size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
                          )}
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {sheet.namaKelas}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {sheet.tahunPelajaran} · {sheet.semester}
                          </span>
                        </div>
                        {sheet.status === 'SKIPPED' && sheet.reason && (
                          <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 pl-5">
                            {sheet.reason}
                          </p>
                        )}
                      </div>

                      {sheet.status === 'OK' ? (
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <Badge variant="outline" className="text-[10px] text-rose-700 border-rose-200 bg-rose-50/70 dark:text-rose-300 dark:border-rose-800 dark:bg-rose-950/30">
                            {sheet.nilaiCount} nilai
                          </Badge>
                          <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-200 bg-amber-50/70 dark:text-amber-300 dark:border-amber-800 dark:bg-amber-950/30">
                            {sheet.raporCount} rapor
                          </Badge>
                          <Badge variant="outline" className="text-[10px] text-slate-600 border-slate-200 bg-slate-50 dark:text-slate-300 dark:border-slate-700 dark:bg-slate-800">
                            {sheet.siswaAkademikCount} histori
                          </Badge>
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-slate-500 border-slate-300 shrink-0">
                          Dilewati
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ── Footer Aksi ── */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isExecuting}
              onClick={onClose}
              className="rounded-xl text-xs cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={
                isLoading ||
                isExecuting ||
                !report ||
                report.rolledBackSheetsCount === 0
              }
              onClick={() => onConfirm(deleteOrphanStudents)}
              className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold px-4 gap-1.5 cursor-pointer"
            >
              <RotateCcw size={13} className={cn(isExecuting && 'animate-spin')} />
              <span>
                {isExecuting
                  ? 'Memproses Rollback...'
                  : `Ya, Rollback ${report?.rolledBackSheetsCount || 0} Rombel`}
              </span>
            </Button>
          </div>
        </div>
      </Modal>
    );
  }
);

RaporStagingRollbackModal.displayName = 'RaporStagingRollbackModal';
