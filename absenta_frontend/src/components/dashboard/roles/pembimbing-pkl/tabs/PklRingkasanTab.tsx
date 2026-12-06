import React, { useMemo } from 'react';
import {
  Users,
  Building2,
  Clock,
  CheckCircle2,
  Calendar,
  CalendarCheck,
  ShieldCheck,
  Award,
  Printer,
  ChevronRight,
  AlertTriangle,
} from 'lucide-react';
import {
  HubCard,
  HubBentoGrid,
  HubActionGrid,
  HubListRow,
  type HubBentoCell,
  type HubActionItem,
} from '@/components/ui/hub';
import type { PklTabId, PklDashboardStats, SiswaBimbinganItem } from '../types';

export interface PklRingkasanTabProps {
  stats: PklDashboardStats;
  tpTahun?: string;
  semesterNama?: string;
  onSelectTab: (tabId: PklTabId) => void;
  onOpenSiswaDetail?: (siswa: SiswaBimbinganItem) => void;
}

export const PklRingkasanTab: React.FC<PklRingkasanTabProps> = ({
  stats,
  tpTahun,
  onSelectTab,
  onOpenSiswaDetail,
}) => {
  const pklPhase = stats.pkl_phase || 'BERLANGSUNG';
  const isPascaPkl = pklPhase === 'PASCA_PKL_PENILAIAN' || pklPhase === 'PASCA_PKL_TUNTAS';
  const belumDinilaiCount = stats.siswa_belum_dinilai ?? 0;
  const sudahDinilaiCount = stats.siswa_sudah_dinilai ?? 0;

  // 1. Bento Grid Metrik Flat (Adaptif mengikuti Fase PKL)
  const bentoCells: HubBentoCell[] = useMemo(
    () => [
      {
        id: 'totalSiswa',
        title: 'Siswa Bimbingan',
        value: `${stats.total_siswa_bimbingan ?? 0} Siswa`,
        subtext: isPascaPkl
          ? `Semua Selesai PKL (${stats.siswa_selesai ?? 0})`
          : (stats.siswa_aktif ?? 0) > 0
          ? `${stats.siswa_aktif} Siswa Aktif`
          : tpTahun
          ? `Periode ${tpTahun}`
          : 'Aktif PKL',
        icon: Users,
        iconColorClass: 'text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60',
        badge: isPascaPkl ? (
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500 text-white">
            Selesai
          </span>
        ) : (stats.siswa_aktif ?? 0) > 0 ? (
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-teal-500 text-white">
            {stats.siswa_aktif} Aktif
          </span>
        ) : undefined,
        onClick: () => onSelectTab('bimbingan'),
      },
      {
        id: 'totalMitra',
        title: 'Mitra Industri DU/DI',
        value: `${stats.total_mitra_industri ?? 0} Perusahaan`,
        subtext: 'Tempat Penempatan',
        icon: Building2,
        iconColorClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60',
        onClick: () => onSelectTab('bimbingan'),
      },
      isPascaPkl
        ? {
            id: 'progresNilai',
            title: 'Progres Penilaian PKL',
            value: `${sudahDinilaiCount}/${stats.total_siswa_bimbingan ?? 0} Siswa`,
            subtext: `${stats.persentase_dinilai ?? 0}% Nilai Lengkap`,
            icon: Award,
            iconColorClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
            onClick: () => onSelectTab('penilaian'),
          }
        : {
            id: 'pendingJurnal',
            title: 'Jurnal Perlu Review',
            value: `${stats.jurnal_pending_review ?? 0} Logbook`,
            subtext: (stats.jurnal_pending_review ?? 0) > 0 ? 'Menunggu Verifikasi' : 'Semua Terverifikasi',
            icon: Clock,
            iconColorClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
            badge: (stats.jurnal_pending_review ?? 0) > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500 text-white animate-pulse">
                Review
              </span>
            ) : undefined,
            onClick: () => onSelectTab('jurnal'),
          },
      isPascaPkl
        ? {
            id: 'belumDinilai',
            title: 'Belum Diisi Nilainya',
            value: `${belumDinilaiCount} Siswa`,
            subtext: belumDinilaiCount > 0 ? 'Segera lengkapi nilai DUDI' : 'Semua Nilai Tuntas',
            icon: belumDinilaiCount > 0 ? AlertTriangle : CheckCircle2,
            iconColorClass:
              belumDinilaiCount > 0
                ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60'
                : 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
            badge: belumDinilaiCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500 text-white animate-pulse">
                Urgent
              </span>
            ) : undefined,
            onClick: () => onSelectTab('penilaian'),
          }
        : {
            id: 'supervisi',
            title: 'Monitoring Terlaksana',
            value: `${stats.total_kunjungan_terlaksana ?? 0} Sesi`,
            subtext: 'Kunjungan Lapangan',
            icon: CheckCircle2,
            iconColorClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
            onClick: () => onSelectTab('monitoring'),
          },
    ],
    [stats, tpTahun, isPascaPkl, belumDinilaiCount, sudahDinilaiCount, onSelectTab]
  );

  // 2. Quick Action Slider (Dipertahankan sesuai permintaan pengguna)
  const quickActions: HubActionItem[] = useMemo(
    () => [
      {
        id: 'act-bimbingan',
        label: 'Siswa Bimbingan',
        icon: Users,
        iconColorClass: 'text-teal-600 dark:text-teal-400',
        badge: (stats.siswa_overdue ?? 0) > 0 ? stats.siswa_overdue : undefined,
        onClick: () => onSelectTab('bimbingan'),
      },
      {
        id: 'act-verif-absensi',
        label: 'Verifikasi Absensi',
        icon: ShieldCheck,
        iconColorClass: 'text-blue-600 dark:text-blue-400',
        badge: (stats.absensi_pending_verification ?? 0) > 0 ? stats.absensi_pending_verification : undefined,
        onClick: () => onSelectTab('verifikasi_absensi'),
      },
      {
        id: 'act-absensi',
        label: 'Rekap Presensi',
        icon: CalendarCheck,
        iconColorClass: 'text-emerald-600 dark:text-emerald-400',
        onClick: () => onSelectTab('absensi'),
      },
      {
        id: 'act-jurnal',
        label: 'Verifikasi Jurnal',
        icon: Clock,
        iconColorClass: 'text-amber-600 dark:text-amber-400',
        badge: (stats.jurnal_pending_review ?? 0) > 0 ? stats.jurnal_pending_review : undefined,
        onClick: () => onSelectTab('jurnal'),
      },
      {
        id: 'act-monitoring',
        label: 'Monitoring PKL',
        icon: Calendar,
        iconColorClass: 'text-indigo-600 dark:text-indigo-400',
        badge: (stats.siswa_belum_dikunjungi ?? 0) > 0 ? stats.siswa_belum_dikunjungi : undefined,
        onClick: () => onSelectTab('monitoring'),
      },
      {
        id: 'act-nilai',
        label: 'Penilaian PKL',
        icon: Award,
        iconColorClass: 'text-emerald-600 dark:text-emerald-400',
        badge: (stats.siswa_belum_dinilai ?? 0) > 0 ? stats.siswa_belum_dinilai : undefined,
        onClick: () => onSelectTab('penilaian'),
      },
      {
        id: 'act-rekap',
        label: 'Cetak Lembar PKL',
        icon: Printer,
        iconColorClass: 'text-purple-600 dark:text-purple-400',
        onClick: () => onSelectTab('rekap'),
      },
    ],
    [
      stats.siswa_overdue,
      stats.absensi_pending_verification,
      stats.jurnal_pending_review,
      stats.siswa_belum_dikunjungi,
      stats.siswa_belum_dinilai,
      onSelectTab,
    ]
  );

  const siswaList = stats.siswa_bimbingan_list || [];
  const kunjunganList = stats.kunjungan_terbaru || [];
  const sortedSiswaByPenilaian = useMemo(() => {
    return [...siswaList].sort((a, b) => {
      const aDone = a.is_nilai_complete ? 1 : 0;
      const bDone = b.is_nilai_complete ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return a.nama_siswa.localeCompare(b.nama_siswa);
    });
  }, [siswaList]);

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* 0. Banner Fase Pasca-PKL (Otomatis muncul saat semua siswa sudah SELESAI & pulang dari DU/DI) */}
      {isPascaPkl && (
        <div
          className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs ${
            belumDinilaiCount > 0
              ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/70 text-amber-950 dark:text-amber-100'
              : 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-100'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white ${
                belumDinilaiCount > 0 ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
            >
              {belumDinilaiCount > 0 ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-black">
                  {belumDinilaiCount > 0
                    ? 'Fase Pasca-PKL: Penuntasan Penilaian Siswa'
                    : 'Seluruh Penilaian PKL Tuntas (100%)'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider text-white ${
                    belumDinilaiCount > 0 ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                >
                  {belumDinilaiCount > 0 ? `Kurang ${belumDinilaiCount} Siswa` : 'Siap Cetak'}
                </span>
              </div>
              <p className="text-[11px] opacity-85 mt-0.5 leading-snug">
                {belumDinilaiCount > 0
                  ? `Seluruh ${stats.total_siswa_bimbingan} siswa bimbingan telah menyelesaikan PKL & kembali ke sekolah. Fokus sekarang: lengkapi nilai DUDI bagi ${belumDinilaiCount} siswa yang belum dinilai.`
                  : `Seluruh ${stats.total_siswa_bimbingan} siswa bimbingan telah selesai PKL dan seluruh nilai telah lengkap. Silakan cetak lembar & sertifikat PKL.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab(belumDinilaiCount > 0 ? 'penilaian' : 'rekap')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer transition-all shadow-xs ${
              belumDinilaiCount > 0
                ? 'bg-amber-500 hover:bg-amber-600 animate-pulse shadow-amber-500/35'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {belumDinilaiCount > 0 ? <Award size={14} /> : <Printer size={14} />}
            <span>{belumDinilaiCount > 0 ? 'Isi Penilaian PKL' : 'Cetak Lembar PKL'}</span>
            <ChevronRight size={13} />
          </button>
        </div>
      )}

      {/* 1. Bento Grid Metrik Flat (Shopee-Grade Hairline) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <HubBentoGrid cells={bentoCells} columns={4} />
      </div>

      {/* 2. Quick Action Slider (Horizontal Slider Dipertahankan) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Aksi Cepat Pembimbing PKL
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl py-2.5 px-1.5 shadow-xs">
          <HubActionGrid items={quickActions} variant="slider" />
        </div>
      </div>

      {/* 3. 2-Column: Siswa Bimbingan & Log Supervisi (Flat Hairline Divider, Bebas Box-in-Box) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
        {/* Kolom Kiri: Siswa Bimbingan Terkini */}
        <HubCard
          title={
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Users size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                  Siswa Bimbingan PKL
                </h3>
                <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 font-medium truncate">
                  {stats.total_siswa_bimbingan} Siswa di {stats.total_mitra_industri} Mitra DU/DI
                </p>
              </div>
            </div>
          }
          actionLabel="Lihat Semua"
          onAction={() => onSelectTab('bimbingan')}
          noPadding
        >
          {siswaList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700 mb-1.5" />
              <p className="font-semibold text-slate-600 dark:text-slate-300">Belum Ada Siswa Bimbingan</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Plotting penugasan akan tampil di sini.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {siswaList.slice(0, 5).map((siswa) => (
                <HubListRow
                  key={siswa.id}
                  title={siswa.nama_siswa}
                  subtitle={
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="font-semibold text-slate-500">{siswa.kelas}</span>
                      <span>•</span>
                      <Building2 size={11} className="shrink-0 text-slate-400" />
                      <span className="truncate">{siswa.nama_mitra}</span>
                    </span>
                  }
                  rightBadge={
                    <span
                      className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full border ${
                        siswa.status === 'AKTIF'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {siswa.status}
                    </span>
                  }
                  onClick={() => onOpenSiswaDetail?.(siswa)}
                />
              ))}
            </div>
          )}
        </HubCard>

        {/* Kolom Kanan: Adaptif — Monitoring Progres Penilaian (Pasca-PKL) vs Log Kunjungan (Saat PKL Berlangsung) */}
        {isPascaPkl ? (
          <HubCard
            title={
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    belumDinilaiCount > 0
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <Award size={15} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                    Monitoring Progres Penilaian PKL
                  </h3>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 font-medium truncate">
                    {sudahDinilaiCount}/{stats.total_siswa_bimbingan} Siswa Sudah Dinilai ({stats.persentase_dinilai}%)
                  </p>
                </div>
              </div>
            }
            actionLabel="Buka Penilaian"
            onAction={() => onSelectTab('penilaian')}
            noPadding
          >
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {sortedSiswaByPenilaian.slice(0, 6).map((siswa) => {
                const isDone = Boolean(siswa.is_nilai_complete);
                return (
                  <HubListRow
                    key={`nilai-${siswa.id}`}
                    title={siswa.nama_siswa}
                    subtitle={
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="font-semibold text-slate-500">{siswa.kelas}</span>
                        <span>•</span>
                        <span className="truncate">{siswa.nama_mitra}</span>
                      </span>
                    }
                    rightBadge={
                      isDone ? (
                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                          {siswa.nilai_akhir != null ? `Nilai: ${siswa.nilai_akhir}` : 'Sudah Dinilai'}
                        </span>
                      ) : (
                        <span className="text-[9.5px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                          Belum Dinilai
                        </span>
                      )
                    }
                    onClick={() => onSelectTab('penilaian')}
                  />
                );
              })}
            </div>
          </HubCard>
        ) : (
        <HubCard
          title={
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Calendar size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                  Monitoring &amp; Kunjungan PKL
                </h3>
                <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 font-medium truncate">
                  Riwayat Kunjungan Pembimbing Sekolah
                </p>
              </div>
            </div>
          }
          actionLabel="Lihat Target"
          onAction={() => onSelectTab('monitoring')}
          noPadding
        >
          {kunjunganList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              <Calendar className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700 mb-1.5" />
              <p className="font-semibold text-slate-600 dark:text-slate-300">Belum Ada Catatan Monitoring</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Catat kunjungan industri untuk memulai log.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {kunjunganList.slice(0, 4).map((kunjungan) => {
                const getTahapBadge = (tahap?: string) => {
                  switch (tahap) {
                    case 'PENGANTARAN':
                      return (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 shrink-0">
                          Pengantaran
                        </span>
                      );
                    case 'PENJEMPUTAN':
                      return (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/80 shrink-0">
                          Penjemputan
                        </span>
                      );
                    case 'INSIDENTAL':
                      return (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 shrink-0">
                          Insidental
                        </span>
                      );
                    default:
                      return (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 shrink-0">
                          Monitoring
                        </span>
                      );
                  }
                };

                return (
                  <div
                    key={kunjungan.id}
                    onClick={() => onSelectTab('monitoring')}
                    className="p-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 active:bg-slate-100 dark:active:bg-slate-800/60 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {getTahapBadge(kunjungan.tahap)}
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {kunjungan.nama_mitra}
                        </span>
                        {kunjungan.total_siswa && kunjungan.total_siswa > 1 && (
                          <span className="text-[10px] text-slate-400 font-medium shrink-0">
                            ({kunjungan.total_siswa} Siswa)
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0 font-medium">
                        {kunjungan.tanggal_kunjungan}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 leading-relaxed">
                      {kunjungan.catatan_supervisi || kunjungan.tujuan || 'Monitoring berkala pelaksanaan PKL.'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </HubCard>
        )}
      </div>
    </div>
  );
};

export default PklRingkasanTab;
