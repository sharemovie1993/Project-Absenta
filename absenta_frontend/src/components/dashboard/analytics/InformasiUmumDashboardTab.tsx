import React, { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Globe,
  BarChart3,
  FileCheck2,
  CheckCircle2,
  Clock,
  BookOpen,
  Sparkles,
  RefreshCw,
  Search,
  Shield,
  Calendar,
  Network,
  Briefcase,
  UserCheck,
  Users,
  Award,
  Lock,
  Activity,
  Leaf,
  Trophy,
  MapPin,
  MessageCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { dashboardHolisticApi } from '@/api/dashboard-holistic.api';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { useJenjang } from '@/hooks/useJenjang';
import { TvModeToggle } from '@/components/ui/TvModeToggle';
import { KepsekTvModeLayout } from '@/components/dashboard/roles/kepsek/KepsekTvModeLayout';

const HolisticAnalyticsDualTab = lazy(() =>
  import('./HolisticAnalyticsDualTab').then((m) => ({ default: m.HolisticAnalyticsDualTab }))
);
const KetarunaanStatistikTab = lazy(() =>
  import('@/components/kesiswaan/program-ketarunaan/KetarunaanStatistikTab').then((m) => ({
    default: m.KetarunaanStatistikTab,
  }))
);
const StrukturDiagram = lazy(() =>
  import('@/components/academic/struktur/StrukturDiagram').then((m) => ({
    default: m.StrukturDiagram,
  }))
);
const BkkHolisticTalentTab = lazy(() =>
  import('@/components/dashboard/roles/bkk/tabs/BkkHolisticTalentTab').then((m) => ({
    default: m.BkkHolisticTalentTab,
  }))
);
const EkologiMonitoringView = lazy(() =>
  import('@/components/kesiswaan/ekologi/EkologiMonitoringView').then((m) => ({
    default: m.EkologiMonitoringView,
  }))
);
const MonitoringKbmWidget = lazy(() =>
  import('@/components/dashboard/shared/MonitoringKbmWidget').then((m) => ({
    default: m.MonitoringKbmWidget,
  }))
);
const PrestasiView = lazy(() =>
  import('@/components/kesiswaan/prestasi').then((m) => ({
    default: m.PrestasiView,
  }))
);
const KaihMonitoringView = lazy(() =>
  import('@/components/kesiswaan/kaih/KaihMonitoringView').then((m) => ({
    default: m.KaihMonitoringView,
  }))
);
const DenahSpasialView = lazy(() =>
  import('@/components/spasial/DenahSpasialView').then((m) => ({
    default: m.DenahSpasialView,
  }))
);
const KotakSaranView = lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({
    default: m.KotakSaranView,
  }))
);

type InfoSection =
  | 'holistic'
  | 'live_kbm'
  | 'rapor'
  | 'prestasi'
  | 'ketarunaan'
  | 'kaih'
  | 'ekologi'
  | 'kinerja'
  | 'operasional'
  | 'struktur'
  | 'bkk'
  | 'denah'
  | 'kotak_saran';

const VALID_INFO_SECTIONS: ReadonlySet<InfoSection> = new Set<InfoSection>([
  'holistic',
  'live_kbm',
  'rapor',
  'prestasi',
  'ketarunaan',
  'kaih',
  'ekologi',
  'kinerja',
  'operasional',
  'struktur',
  'bkk',
  'denah',
  'kotak_saran',
]);

interface InformasiUmumDashboardTabProps {
  highlightKelasNama?: string;
}

export const InformasiUmumDashboardTab: React.FC<InformasiUmumDashboardTabProps> = React.memo(({
  highlightKelasNama,
}) => {
  const { jenjang } = useJenjang();
  const isSmk = ['SMK', 'MAK'].includes(String(jenjang || '').toUpperCase());
  const [searchParams, setSearchParams] = useSearchParams();

  const urlSubtab = searchParams.get('subtab') as InfoSection | null;
  const [section, setSection] = useState<InfoSection>(() =>
    urlSubtab && VALID_INFO_SECTIONS.has(urlSubtab) ? urlSubtab : 'holistic'
  );

  // Sinkronkan sub-tab dari URL (?tab=informasi_umum&subtab=denah | kotak_saran | ...)
  useEffect(() => {
    if (urlSubtab && VALID_INFO_SECTIONS.has(urlSubtab) && urlSubtab !== section) {
      setSection(urlSubtab);
    }
  }, [urlSubtab, section]);

  const handleSelectSection = (nextSection: InfoSection) => {
    setSection(nextSection);
    if (searchParams.get('tab') === 'informasi_umum') {
      setSearchParams({ tab: 'informasi_umum', subtab: nextSection }, { replace: true });
    }
  };
  const [raporSubView, setRaporSubView] = useState<'readiness' | 'input' | 'eskul'>('readiness');
  const [searchQuery, setSearchQuery] = useState('');
  const [opsScope, setOpsScope] = useState<'1_minggu' | '1_bulan' | '1_semester' | '1_tahun'>('1_bulan');

  const { data: infoRes, isLoading: loadingInfo, isFetching, refetch } = useQuery({
    queryKey: ['informasi-umum-school-output'],
    queryFn: () => dashboardHolisticApi.getInformasiUmum(),
    enabled: section === 'rapor',
    staleTime: 3 * 60 * 1000,
  });

  const { data: opsRes, isLoading: loadingOps, isFetching: fetchingOps, refetch: refetchOps } = useQuery({
    queryKey: ['informasi-umum-operasional', opsScope],
    queryFn: () => dashboardHolisticApi.getInformasiUmumOperasional(opsScope),
    enabled: section === 'operasional' || section === 'struktur',
    staleTime: 3 * 60 * 1000,
  });

  const { data: kinerjaRes, isLoading: loadingKinerja, isFetching: fetchingKinerja, refetch: refetchKinerja } = useQuery({
    queryKey: ['informasi-umum-kinerja'],
    queryFn: () => dashboardHolisticApi.getInformasiUmumKinerja(),
    enabled: section === 'kinerja',
    staleTime: 5 * 60 * 1000,
  });

  const infoData = infoRes?.data;
  const readiness = infoData?.readiness;
  const eskul = infoData?.eskul;
  const inputNilai = infoData?.input_nilai;

  const readinessClasses: any[] = Array.isArray(readiness?.classes) ? readiness.classes : [];
  const inputTeachers: any[] = Array.isArray(inputNilai?.teachers) ? inputNilai.teachers : [];
  const eskulItems: any[] = Array.isArray(eskul?.eskuls) ? eskul.eskuls : [];

  const q = searchQuery.trim().toLowerCase();

  const filteredReadiness = readinessClasses.filter(
    (c) =>
      !q ||
      String(c.nama_kelas || '').toLowerCase().includes(q) ||
      String(c.wali_kelas?.nama_guru || '').toLowerCase().includes(q)
  );

  const filteredTeachers = inputTeachers.filter(
    (t) =>
      !q ||
      String(t.nama_guru || '').toLowerCase().includes(q) ||
      String(t.nip || '').toLowerCase().includes(q)
  );

  const filteredEskul = eskulItems.filter(
    (e) =>
      !q ||
      String(e.nama_eskul || '').toLowerCase().includes(q) ||
      (Array.isArray(e.pembina_list)
        ? e.pembina_list.map((p: any) => p.nama_guru).join(' ').toLowerCase().includes(q)
        : false)
  );

  const opsData = opsRes?.data;
  const classAttendanceSummary = useMemo(() => {
    const students: any[] = Array.isArray(opsData?.kehadiran_sekolah?.students)
      ? opsData!.kehadiran_sekolah.students
      : [];
    const byClass = new Map<
      string,
      { kelas: string; totalSiswa: number; hadir: number; sakit: number; izin: number; alpa: number }
    >();
    students.forEach((s) => {
      const k = s.kelas_nama || s.nama_kelas || s.kelas || 'Lainnya';
      const curr = byClass.get(k) || { kelas: k, totalSiswa: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0 };
      curr.totalSiswa += 1;
      curr.hadir += Number(s.HADIR ?? s.hadir ?? 0);
      curr.sakit += Number(s.SAKIT ?? s.sakit ?? 0);
      curr.izin += Number(s.IZIN ?? s.izin ?? 0);
      curr.alpa += Number(s.ALPA ?? s.alpa ?? 0);
      byClass.set(k, curr);
    });
    return Array.from(byClass.values())
      .map((row) => {
        const total = row.hadir + row.sakit + row.izin + row.alpa;
        const pct = total > 0 ? Math.round((row.hadir / total) * 100) : 0;
        return { ...row, pct };
      })
      .sort((a, b) => a.kelas.localeCompare(b.kelas));
  }, [opsData]);

  const navItems: Array<{ id: InfoSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'holistic', label: 'Analitik Holistik', icon: BarChart3 },
    { id: 'live_kbm', label: 'Live KBM', icon: Activity },
    { id: 'rapor', label: 'Progres Rapor', icon: FileCheck2 },
    { id: 'prestasi', label: 'Prestasi Siswa', icon: Trophy },
    { id: 'ketarunaan', label: 'Ketarunaan', icon: Shield },
    { id: 'kaih', label: '7 Kebiasaan (KAIH)', icon: Sparkles },
    { id: 'ekologi', label: 'Rapor Ekologi', icon: Leaf },
    { id: 'kinerja', label: 'Kinerja Guru', icon: Award },
    { id: 'operasional', label: 'Agenda, Piket & Hadir', icon: Calendar },
    { id: 'struktur', label: 'Struktur Sekolah', icon: Network },
    { id: 'denah', label: 'Denah Sekolah', icon: MapPin },
    { id: 'kotak_saran', label: 'Kotak Saran', icon: MessageCircle },
    ...(isSmk ? [{ id: 'bkk' as InfoSection, label: 'BKK & Alumni', icon: Briefcase }] : []),
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 items-start w-full min-w-0">
      {/* Left Column: Sidebar Navigasi Informasi Umum */}
      <aside className="lg:sticky lg:top-4 space-y-3 min-w-0">
        <div className="bg-gradient-to-br from-indigo-600 to-cyan-600 rounded-2xl p-4 text-white shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-xs border border-white/20 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold leading-tight truncate">
                  Informasi Umum
                </h2>
                <p className="text-[11px] text-indigo-100/90 leading-tight mt-0.5">
                  Terbuka Lintas Role
                </p>
              </div>
            </div>
            <TvModeToggle className="!bg-white/15 !border-white/25 !text-white hover:!bg-white/25 shrink-0" />
          </div>
          <p className="text-[11px] text-white/85 leading-relaxed">
            Pusat data hasil olahan sekolah tanpa filter akses.
          </p>
        </div>
        <KepsekTvModeLayout />

        <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible custom-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={cn(
                  'shrink-0 lg:w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Column: Main Content Canvas */}
      <main className="min-w-0 space-y-4">
        {section === 'holistic' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <HolisticAnalyticsDualTab publicView={true} />
          </Suspense>
        )}

        {section === 'live_kbm' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <MonitoringKbmWidget isExecutive={false} defaultTeacherFilter="ALL" readOnly={true} />
          </Suspense>
        )}

        {section === 'ekologi' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <EkologiMonitoringView hideLayout roleMode="kurikulum" readOnly defaultSubTab="rekap" />
          </Suspense>
        )}

        {section === 'prestasi' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <PrestasiView hideLayout={true} readOnly={true} />
          </Suspense>
        )}

        {section === 'kaih' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <KaihMonitoringView isEmbedded={true} readOnly={true} />
          </Suspense>
        )}

        {section === 'denah' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs h-[68vh] min-h-[460px] max-h-[780px]">
              <DenahSpasialView
                hideLayout={true}
                readOnly={true}
                highlightKelasNama={highlightKelasNama || undefined}
                eventName="Denah Sekolah & Pembagian Rapor"
              />
            </div>
          </Suspense>
        )}

        {section === 'kotak_saran' && (
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
            <KotakSaranView hideLayout />
          </Suspense>
        )}

      {section === 'ketarunaan' && (
        <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
          <KetarunaanStatistikTab jadwalKegiatanId={null} />
        </Suspense>
      )}

      {section === 'kinerja' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 px-4 py-2.5 rounded-xl">
            <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                Mode Apresiasi & Agregat Sekolah — Catatan supervisi personal & detail individu non-unggulan tetap dijaga privat.
              </span>
            </div>
            <button
              type="button"
              onClick={() => refetchKinerja()}
              disabled={fetchingKinerja}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 cursor-pointer"
            >
              <RefreshCw className={cn('w-3 h-3', fetchingKinerja && 'animate-spin')} />
              <span>Muat Ulang</span>
            </button>
          </div>

          {loadingKinerja ? (
            <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
          ) : (
            <>
              {/* Agregat Sekolah & 6 Pilar */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Rata-Rata Kinerja Guru Sekolah
                    </span>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-indigo-600 dark:text-indigo-400">
                        {kinerjaRes?.data?.summary?.avgScore ?? 0}
                      </span>
                      <span className="text-xs font-semibold text-slate-400">/ 100</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Total dievaluasi: <strong>{kinerjaRes?.data?.summary?.totalGuru ?? 0}</strong> Guru
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {(['A', 'B', 'C', 'D'] as const).map((pred) => (
                      <div key={pred} className="text-center p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                        <div className="text-[10px] font-bold text-slate-400">Predikat {pred}</div>
                        <div className="text-sm font-black text-slate-800 dark:text-slate-100 mt-0.5">
                          {kinerjaRes?.data?.summary?.predikatDist?.[pred] ?? 0}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Rata-Rata 6 Pilar Kinerja Sekolah
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { label: 'Presensi Kehadiran', val: kinerjaRes?.data?.summary?.pillarAverages?.presensi ?? 0 },
                      { label: 'Realisasi Jam KBM', val: kinerjaRes?.data?.summary?.pillarAverages?.kbmJam ?? 0 },
                      { label: 'Pengisian Jurnal KBM', val: kinerjaRes?.data?.summary?.pillarAverages?.jurnalKbm ?? 0 },
                      { label: 'Perangkat Ajar', val: kinerjaRes?.data?.summary?.pillarAverages?.perangkatAjar ?? 0 },
                      { label: 'Supervisi Akademik', val: kinerjaRes?.data?.summary?.pillarAverages?.supervisi ?? 0 },
                      { label: 'Tugas Tambahan', val: kinerjaRes?.data?.summary?.pillarAverages?.tugasTambahan ?? 0 },
                    ].map((p) => (
                      <div key={p.label} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-slate-600 dark:text-slate-300">{p.label}</span>
                          <span className="font-bold text-slate-800 dark:text-slate-100">{p.val}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, p.val))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Papan Apresiasi Top Performers */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/60 dark:bg-slate-900/60">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-500" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Papan Apresiasi — Guru Berkinerja Unggul (Top 10)
                    </h3>
                  </div>
                </div>
                {(kinerjaRes?.data?.topPerformers || []).length === 0 ? (
                  <div className="py-10 text-center text-xs font-semibold text-slate-400">
                    Belum ada data guru berpredikat A/B pada periode ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {(kinerjaRes?.data?.topPerformers || []).map((t, idx) => (
                      <div
                        key={t.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={cn(
                              'w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0',
                              idx === 0
                                ? 'bg-amber-100 text-amber-700'
                                : idx === 1
                                ? 'bg-slate-200 text-slate-700'
                                : idx === 2
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            )}
                          >
                            {idx + 1}
                          </span>
                          <PersonPhoto name={t.nama} foto={t.foto} variant="circle" size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                              {t.nama}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {t.jabatan}{t.mapel && t.mapel !== '-' ? ` • ${t.mapel}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            Predikat {t.predikat}
                          </span>
                          <span className="text-sm font-black text-indigo-600 dark:text-indigo-400 w-10 text-right">
                            {t.compositeScore}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {section === 'bkk' && (
        <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
          <BkkHolisticTalentTab />
        </Suspense>
      )}

      {section === 'struktur' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
          {loadingOps ? (
            <div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
          ) : (
            <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
              <StrukturDiagram
                isReadOnly={true}
                initialTreeData={opsData?.struktur?.tree || {}}
                initialJurusans={opsData?.struktur?.jurusans || {}}
              />
            </Suspense>
          )}
        </div>
      )}

      {section === 'operasional' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Hari: <span className="font-bold text-slate-800 dark:text-slate-200">{opsData?.hari || '-'}</span> • Tanggal:{' '}
              <span className="font-bold text-slate-800 dark:text-slate-200">{opsData?.today || '-'}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
                {(
                  [
                    { id: '1_minggu', label: '1 Minggu' },
                    { id: '1_bulan', label: '1 Bulan' },
                    { id: '1_semester', label: '1 Semester' },
                    { id: '1_tahun', label: '1 Tahun' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOpsScope(opt.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer',
                      opsScope === opt.id
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => refetchOps()}
                disabled={fetchingOps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', fetchingOps && 'animate-spin')} />
                <span>Muat Ulang</span>
              </button>
            </div>
          </div>

          {loadingOps ? (
            <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* 1. Petugas Piket Hari Ini */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Guru Piket Hari Ini
                    </h3>
                  </div>
                  {(opsData?.piket_hari_ini || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Tidak ada jadwal piket hari ini.</p>
                  ) : (
                    <div className="space-y-2">
                      {(opsData?.piket_hari_ini || []).map((p: any) => (
                        <div
                          key={p.id}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                        >
                          <PersonPhoto name={p.Guru?.nama_guru} foto={p.Guru?.foto} variant="circle" size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                              {p.Guru?.nama_guru || '-'}
                            </p>
                            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                              {p.pos_piket || 'Piket Umum'}
                              {p.jam_mulai ? ` • ${p.jam_mulai}${p.jam_selesai ? `–${p.jam_selesai}` : ''}` : ''}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Periode Operasional KBM / Non-KBM / PKL Aktif */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Periode Operasional & Non-KBM
                    </h3>
                  </div>
                  {(opsData?.periode_operasional || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Semua kelas berjalan KBM reguler.</p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
                      {(opsData?.periode_operasional || []).map((po: any) => (
                        <div
                          key={po.id}
                          className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                              {po.nama}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 shrink-0">
                              {po.tipe}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
                            {String(po.tanggal_mulai || '').slice(0, 10)} s.d. {String(po.tanggal_selesai || '').slice(0, 10)}
                            {po.target_semua_kelas ? ' • Seluruh Sekolah' : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Kalender Akademik */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Kalender Akademik
                    </h3>
                  </div>
                  {(opsData?.kalender || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Belum ada agenda kalender akademik.</p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
                      {(opsData?.kalender || []).slice(0, 12).map((k: any) => (
                        <div
                          key={k.id}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                              {k.judul}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                              {k.jenis}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {String(k.tanggal_mulai || '').slice(0, 10)} s.d. {String(k.tanggal_selesai || '').slice(0, 10)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 4. Ringkasan Kehadiran Sekolah Per Kelas */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Ringkasan Kehadiran (
                      {opsScope === '1_minggu'
                        ? `1 Minggu Terakhir • ${opsData?.bulan || '-'}`
                        : opsScope === '1_bulan'
                        ? `Bulan ${opsData?.bulan || '-'}`
                        : opsScope === '1_semester'
                        ? '1 Semester Aktif'
                        : '1 Tahun Pelajaran'}
                      )
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {classAttendanceSummary.length} Kelas
                  </span>
                </div>
                {classAttendanceSummary.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">Belum ada data rekap kehadiran bulan ini.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {classAttendanceSummary.map((row) => (
                      <div
                        key={row.kelas}
                        className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                            {row.kelas}
                          </span>
                          <span
                            className={cn(
                              'text-xs font-black',
                              row.pct >= 90
                                ? 'text-emerald-600'
                                : row.pct >= 75
                                ? 'text-amber-600'
                                : 'text-rose-600'
                            )}
                          >
                            {row.pct}%
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
                          {row.totalSiswa} siswa • H:{row.hadir} S:{row.sakit} I:{row.izin} A:{row.alpa}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {section === 'rapor' && (
        <div className="space-y-4">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setRaporSubView('readiness')}
              className={cn(
                'text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 cursor-pointer',
                raporSubView === 'readiness'
                  ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kesiapan Cetak Walas
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
                  {readiness?.meta?.clear_count ?? 0}/{readiness?.meta?.total_kelas ?? 0}
                </span>
                <span className="text-xs font-semibold text-slate-500">Kelas Siap</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                {infoData?.periode ? `${infoData.periode.tahun} • ${infoData.periode.nama_semester}` : 'Periode Aktif'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setRaporSubView('input')}
              className={cn(
                'text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 cursor-pointer',
                raporSubView === 'input'
                  ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Progres Input Nilai
                </span>
                <BookOpen className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
                  {inputNilai?.meta?.guru_completed ?? 0}/{inputNilai?.meta?.total_guru ?? 0}
                </span>
                <span className="text-xs font-semibold text-slate-500">Guru Tuntas</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Akumulasi mapel KBM aktif
              </p>
            </button>

            <button
              type="button"
              onClick={() => setRaporSubView('eskul')}
              className={cn(
                'text-left p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 cursor-pointer',
                raporSubView === 'eskul'
                  ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Progres Ekstrakurikuler
                </span>
                <Sparkles className="w-4 h-4 text-purple-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
                  {eskul?.meta?.locked_count ?? 0}/{eskul?.meta?.total_eskul ?? 0}
                </span>
                <span className="text-xs font-semibold text-slate-500">Eskul Dikunci</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Kesiapan nilai eskul rapor
              </p>
            </button>
          </div>

          {/* Filter & Refresh Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/60 dark:bg-slate-900/60">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    raporSubView === 'readiness'
                      ? 'Cari kelas atau wali kelas...'
                      : raporSubView === 'input'
                      ? 'Cari nama guru atau NIP...'
                      : 'Cari ekstrakurikuler atau pembina...'
                  }
                  className="w-full pl-9 pr-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
                <span>Muat Ulang</span>
              </button>
            </div>

            {loadingInfo ? (
              <div className="p-8 space-y-2.5 animate-pulse">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
                ))}
              </div>
            ) : raporSubView === 'readiness' ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredReadiness.length === 0 ? (
                  <div className="py-12 text-center text-xs font-semibold text-slate-400">
                    Belum ada data kesiapan kelas.
                  </div>
                ) : (
                  filteredReadiness.map((c: any) => (
                    <div
                      key={c.kelas_id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                            {c.nama_kelas}
                          </span>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-bold',
                              c.is_ready_to_print
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            )}
                          >
                            {c.is_ready_to_print ? 'Siap Cetak' : `${c.pending_gates?.length ?? 0} Belum Siap`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          Wali Kelas: {c.wali_kelas?.nama_guru || 'Belum ditentukan'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-semibold border',
                            c.is_ready_to_print
                              ? 'bg-emerald-50/70 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          )}
                        >
                          Gate: {c.gates_ok ?? 0}/{c.gates_total ?? 0} Siap
                        </span>
                        {(c.pending_gates || []).map((g: any) => (
                          <span
                            key={g.key}
                            className="px-2 py-0.5 rounded-md text-[10px] font-semibold border bg-amber-50/70 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800"
                          >
                            {g.label}: {g.detail || 'Belum tuntas'}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : raporSubView === 'input' ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredTeachers.length === 0 ? (
                  <div className="py-12 text-center text-xs font-semibold text-slate-400">
                    Belum ada data progres input nilai guru.
                  </div>
                ) : (
                  filteredTeachers.map((t: any) => {
                    const tuntas = t.tuntas_tugas ?? 0;
                    const total = t.total_tugas ?? 0;
                    const isDone = t.status === 'completed' || (tuntas >= total && total > 0);
                    return (
                      <div
                        key={t.guru_id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {t.nama_guru}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {tuntas}/{total} rombel-mapel tuntas
                          </div>
                        </div>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0',
                            isDone
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          )}
                        >
                          {isDone ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          {t.percentage ?? 0}%
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredEskul.length === 0 ? (
                  <div className="py-12 text-center text-xs font-semibold text-slate-400">
                    Belum ada data progres ekstrakurikuler.
                  </div>
                ) : (
                  filteredEskul.map((e: any) => {
                    const pembinaNames = Array.isArray(e.pembina_list) && e.pembina_list.length > 0
                      ? e.pembina_list.map((p: any) => p.nama_guru).filter(Boolean).join(', ')
                      : '-';
                    return (
                      <div
                        key={e.jenis_kegiatan_id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {e.nama_eskul}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            Pembina: {pembinaNames} • {e.graded_count ?? 0}/{e.total_anggota ?? 0} anggota dinilai
                          </div>
                        </div>
                        <span
                          className={cn(
                            'px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0',
                            e.is_locked
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          )}
                        >
                          {e.is_locked ? 'Dikunci' : 'Belum Dikunci'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}
      </main>
    </div>
  );
});

InformasiUmumDashboardTab.displayName = 'InformasiUmumDashboardTab';
