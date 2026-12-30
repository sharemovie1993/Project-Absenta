import React, { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  RefreshCw,
  ShieldCheck,
  Users,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Loader } from '@/components/ui/Loader';
import {
  getUserReconciliationAudit,
  provisionMissingSiswaAccounts,
  type MissingUserSiswaItem,
} from '@/api/user.api';

interface UserReconciliationAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFilterAlumniNonAktif?: () => void;
  onProvisionSuccess?: () => void;
}

export const UserReconciliationAuditModal: React.FC<UserReconciliationAuditModalProps> = ({
  isOpen,
  onClose,
  onFilterAlumniNonAktif,
  onProvisionSuccess,
}) => {
  const [provisioning, setProvisioning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [showNonAktifList, setShowNonAktifList] = useState(false);

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['user-reconciliation-audit'],
    queryFn: getUserReconciliationAudit,
    enabled: isOpen,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const audit = res?.data;
  const summary = audit?.summary;
  const missingAktif = audit?.missing_user_siswa_aktif || [];
  const missingNonAktif = audit?.missing_user_siswa_nonaktif || [];
  const statusRows = audit?.siswa_by_status || [];

  const handleProvisionTargets = useCallback(
    async (targets: MissingUserSiswaItem[]) => {
      if (targets.length === 0 || provisioning) return;
      try {
        setProvisioning(true);
        setProgressPct(5);
        setProgressLabel(`Menyiapkan pembuatan ${targets.length} akun login siswa...`);

        const chunkSize = 10;
        let totalCreated = 0;
        let totalFailed = 0;

        for (let i = 0; i < targets.length; i += chunkSize) {
          const chunk = targets.slice(i, i + chunkSize);
          const ids = chunk.map((s) => s.id);
          const resp = await provisionMissingSiswaAccounts(ids);
          totalCreated += resp?.data?.created_count || 0;
          totalFailed += resp?.data?.failed_count || 0;
          const processed = Math.min(targets.length, i + chunk.length);
          setProgressPct(Math.round((processed / targets.length) * 100));
          setProgressLabel(`Memproses ${processed} / ${targets.length} siswa (Berhasil: ${totalCreated})...`);
        }

        if (totalFailed > 0) {
          toast(`Selesai: ${totalCreated} akun dibuat, ${totalFailed} gagal.`, { icon: '⚠️' });
        } else {
          toast.success(`Berhasil membuat ${totalCreated} akun login siswa otomatis.`);
        }
        await refetch();
        onProvisionSuccess?.();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal membuat akun login siswa';
        toast.error(msg);
      } finally {
        setProvisioning(false);
        setProgressPct(0);
        setProgressLabel('');
      }
    },
    [provisioning, refetch, onProvisionSuccess]
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-tight">
              Audit Rekonsiliasi Akun vs Master Data
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">
              Komparasi real-time tabel User dengan Master Siswa lintas angkatan, Guru, &amp; Anggota Koperasi
            </p>
          </div>
        </div>
      }
    >
      <div className="space-y-4 mt-2">
        {isLoading ? (
          <div className="flex justify-center items-center py-16">
            <Loader size="lg" />
          </div>
        ) : !audit || !summary ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Gagal memuat data rekonsiliasi.
          </div>
        ) : (
          <>
            {/* 1. Ringkasan 1-Card Flat Bento Strip */}
            <div className="bg-slate-50/70 dark:bg-slate-950 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/70 dark:divide-slate-800">
                <div className="p-3">
                  <div className="text-[10.5px] font-semibold text-slate-500">Total Akun User</div>
                  <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
                    {summary.total_users.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] font-semibold text-slate-500">Master Siswa (All)</div>
                  <div className="text-lg font-extrabold text-sky-600 dark:text-sky-400 tabular-nums mt-0.5">
                    {summary.total_siswa_master.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] font-semibold text-slate-500">Master Guru</div>
                  <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                    {summary.total_guru_master.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10.5px] font-semibold text-slate-500">Koperasi Eksternal</div>
                  <div className="text-lg font-extrabold text-teal-600 dark:text-teal-400 tabular-nums mt-0.5">
                    {summary.total_member_eksternal.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-3 col-span-2 sm:col-span-1">
                  <div className="text-[10.5px] font-semibold text-slate-500">Akun Yatim (Sampah)</div>
                  <div
                    className={`text-lg font-extrabold tabular-nums mt-0.5 ${
                      summary.orphan_users_count > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {summary.orphan_users_count.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Breakdown Master Siswa per Status */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-500" />
                  Rincian Master Siswa Lintas Angkatan ({summary.total_siswa_master.toLocaleString('id-ID')} Siswa)
                </h4>
                <button
                  type="button"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-indigo-600 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
                  Segarkan
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/40 dark:bg-slate-900">
                      <th className="py-2 px-4 font-bold">Status Siswa</th>
                      <th className="py-2 px-4 font-bold text-right">Punya Akun Login</th>
                      <th className="py-2 px-4 font-bold text-right">Tanpa Akun Login</th>
                      <th className="py-2 px-4 font-bold text-right">Total Master</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {statusRows?.map((row) => (
                      <tr key={row.status}>
                        <td className="py-2 px-4 font-bold text-slate-800 dark:text-slate-200">
                          {row.status}
                        </td>
                        <td className="py-2 px-4 text-right font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                          {row.with_user.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-4 text-right font-mono font-bold">
                          {row.without_user > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/50">
                              {row.without_user.toLocaleString('id-ID')}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-2 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {row.total.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. Info Alumni / Non-Aktif yang Akun Login-nya Masih ACTIVE */}
            {summary.alumni_masih_aktif_login_count > 0 && (
              <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-sky-900 dark:text-sky-200">
                  Terdapat <strong>{summary.alumni_masih_aktif_login_count.toLocaleString('id-ID')} akun siswa Lulus/Pindah/Non-Aktif</strong> yang status login-nya masih <strong>ACTIVE</strong>.
                </span>
                {onFilterAlumniNonAktif && (
                  <button
                    type="button"
                    onClick={() => {
                      onFilterAlumniNonAktif();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-sky-100 dark:bg-sky-950 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Tinjau di Tabel
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {/* 4. Progress Bar saat Auto-Provisioning */}
            {provisioning && (
              <div className="p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-indigo-800 dark:text-indigo-200">
                  <span>{progressLabel}</span>
                  <span className="tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-indigo-100 dark:bg-indigo-900/60 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* 5. Daftar Siswa AKTIF Tanpa Akun Login */}
            <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/50 overflow-hidden bg-white dark:bg-slate-900">
              <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/25 border-b border-amber-100 dark:border-amber-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  {missingAktif.length > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>
                    Siswa AKTIF Tanpa Akun Login ({summary.siswa_aktif_tanpa_user_count} Siswa)
                  </span>
                </div>
                {missingAktif.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={provisioning}
                    onClick={() => handleProvisionTargets(missingAktif)}
                    className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5 shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Buat Akun Otomatis ({missingAktif.length})
                  </Button>
                )}
              </div>

              {missingAktif.length === 0 ? (
                <div className="p-4 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Seluruh siswa berstatus AKTIF sudah memiliki akun login.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {missingAktif?.map((s) => (
                    <div
                      key={s.id}
                      className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                          {s.nama_siswa}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          NIS: {s.nis || '-'} • NISN: {s.nisn || '-'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50">
                          {s.kelas || 'Belum Diplot'}
                        </span>
                        <button
                          type="button"
                          disabled={provisioning}
                          onClick={() => handleProvisionTargets([s])}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          + Buat Akun
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 6. Daftar Siswa Non-Aktif Tanpa Akun Login (Collapsible) */}
            {missingNonAktif.length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setShowNonAktifList((v) => !v)}
                  className="w-full px-4 py-2.5 bg-slate-50/70 dark:bg-slate-950 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <span>
                    Siswa Non-Aktif (TIDAK_AKTIF / Pindah / Keluar) Tanpa Akun Login ({missingNonAktif.length} Siswa)
                  </span>
                  {showNonAktifList ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showNonAktifList && (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {missingNonAktif?.map((s) => (
                      <div key={s.id} className="px-4 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {s.nama_siswa}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            NIS: {s.nis || '-'} • NISN: {s.nisn || '-'}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                          {s.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose} className="h-9 px-4 rounded-xl text-xs font-bold">
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default UserReconciliationAuditModal;
