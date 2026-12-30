import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getMyActionHub, type UnifiedActionItem } from '@/api/dashboard.api';
import { dashboardHolisticApi } from '@/api/dashboard-holistic.api';
import {
  Users,
  UserCheck,
  BookOpen,
  FileCheck2,
  ShieldAlert,
  Award,
  Clock,
  AlertTriangle,
  GraduationCap,
  Shield,
  Laptop,
  Sparkles,
  Radio,
  GitCompare,
  Printer,
  ChevronRight,
  Flag,
  CheckCircle2,
} from 'lucide-react';
import { Badge } from '@/components/ui';
import {
  HubCard,
  HubActionGrid,
  HubListRow,
  type HubActionItem,
} from '@/components/ui/hub';
import { useSchoolPhase } from '@/hooks/useSchoolPhase';
import { useCbtOperationMode, isCbtEventExpired } from '@/components/cbt/cbtModeHelper';
import { cn } from '@/lib/utils';
import type { WaliKelasTabId, WalasDashboardData } from '../types';

export interface WalasSubjectProgressSummary {
  totalMapel: number;
  mapelCompleted: number;
  mapelPartial: number;
  mapelEmpty: number;
  percentage: number;
  emptyMapelNames: string[];
  partialMapelNames: string[];
}

export interface WalasBerandaTabProps {
  data?: WalasDashboardData;
  isLoading?: boolean;
  remedialCount?: number;
  unassessedCount?: number;
  subjectProgress?: WalasSubjectProgressSummary | null;
  isSubjectProgressLoading?: boolean;
  dapodikMismatchCount?: number;
  kelasId?: string;
  kelasNama?: string;
  onSelectTab: (tabId: WaliKelasTabId) => void;
  onOpenJurnalModal?: () => void;
}

interface PriorityCardItem {
  id: string;
  title: string;
  value: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tone: 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'sky';
  ctaLabel: string;
  onClick: () => void;
}

const TONE_MAP: Record<PriorityCardItem['tone'], { box: string; icon: string; val: string }> = {
  indigo: {
    box: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/60',
    icon: 'bg-indigo-600 text-white',
    val: 'text-indigo-700 dark:text-indigo-300',
  },
  emerald: {
    box: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/60',
    icon: 'bg-emerald-600 text-white',
    val: 'text-emerald-700 dark:text-emerald-300',
  },
  amber: {
    box: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/60',
    icon: 'bg-amber-500 text-white',
    val: 'text-amber-700 dark:text-amber-300',
  },
  rose: {
    box: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60',
    icon: 'bg-rose-600 text-white',
    val: 'text-rose-700 dark:text-rose-300',
  },
  violet: {
    box: 'bg-violet-50/70 dark:bg-violet-950/30 border-violet-200/80 dark:border-violet-800/60',
    icon: 'bg-violet-600 text-white',
    val: 'text-violet-700 dark:text-violet-300',
  },
  sky: {
    box: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-800/60',
    icon: 'bg-sky-600 text-white',
    val: 'text-sky-700 dark:text-sky-300',
  },
};

export const WalasBerandaTab: React.FC<WalasBerandaTabProps> = React.memo(({
  data,
  isLoading,
  remedialCount = 0,
  unassessedCount = 0,
  subjectProgress = null,
  isSubjectProgressLoading = false,
  dapodikMismatchCount = 0,
  kelasId,
  kelasNama,
  onSelectTab,
  onOpenJurnalModal,
}) => {
  const navigate = useNavigate();
  const { phase } = useSchoolPhase();
  const { activeEvent, eventName } = useCbtOperationMode();

  const activeKelasId = kelasId || data?.kelasInfo?.id;
  const { data: holisticRes } = useQuery({
    queryKey: ['holistic-student-analytics', '1M', '', activeKelasId || '', 'scoped'],
    queryFn: () =>
      dashboardHolisticApi.getStudentHolistic({
        scope: '1M',
        kelas_id: activeKelasId,
      }),
    enabled: Boolean(activeKelasId),
    staleTime: 5 * 60 * 1000,
  });
  const holisticEws = useMemo(() => holisticRes?.data?.ews || [], [holisticRes?.data?.ews]);

  const { data: actionHubRes } = useQuery({
    queryKey: ['my-action-hub-dashboard'],
    queryFn: () =>
      getMyActionHub().catch(() => ({
        success: true,
        data: { summary: { total: 0, critical: 0, today: 0, upcoming: 0 }, actions: [] },
      })),
    staleTime: 30_000,
    enabled: !data?.academicContext?.isHistoricalPeriod,
  });

  const walasBiodataAction = useMemo<UnifiedActionItem | null>(() => {
    const items: UnifiedActionItem[] = actionHubRes?.data?.actions || [];
    const biodataItems = items.filter((a) => a.id.startsWith('walas_biodata_siswa_'));
    if (biodataItems.length === 0) return null;
    if (activeKelasId) {
      const exact = biodataItems.find((a) => a.sourceModule?.entityId === activeKelasId);
      if (exact) return exact;
    }
    return biodataItems[0];
  }, [actionHubRes, activeKelasId]);

  const phaseCode = phase?.primary_phase || 'NORMAL_KBM';
  const isCbtPhase = Boolean(activeEvent) && !isCbtEventExpired(activeEvent) && phaseCode !== 'LIBUR_RESMI';
  const isKbmPausedPhase =
    isCbtPhase ||
    ['PASCA_ASAS', 'CLASSMEETING', 'LIBUR_RESMI', 'WEEKEND', 'PEKAN_P5', 'MPLS', 'RAMADHAN', 'UKK', 'UJIAN_SEKOLAH'].includes(phaseCode);

  const isHistorical = data?.academicContext?.isHistoricalPeriod ?? false;
  const kehadiran = data?.kehadiranStats;
  const totalSiswa = data?.kelasInfo?.totalSiswa ?? 0;
  const totalLaki = data?.kelasInfo?.totalLaki ?? 0;
  const totalPerempuan = data?.kelasInfo?.totalPerempuan ?? 0;
  const ruang = data?.kelasInfo?.ruang || '-';
  const rombelLabel = kelasNama || data?.kelasInfo?.nama_kelas || 'Rombel Binaan';
  const hadir = kehadiran?.hadir ?? 0;
  const rateKehadiran = totalSiswa > 0 ? (kehadiran?.persentase ?? 0) : 0;
  const ewsAlerts = data?.earlyWarningAlerts ?? [];
  const kbmAktif = data?.kbmAktifHariIni;
  const izinPending = data?.izinPendingCount ?? 0;
  const totalJurnal = data?.totalJurnalWalasTercatat ?? 0;
  const totalPelanggaran = data?.totalPelanggaranPeriodeIni ?? 0;
  const totalPrestasi = data?.totalPrestasiPeriodeIni ?? 0;
  const daftarTidakHadir = kehadiran?.daftarTidakHadirHariIni ?? [];

  const totalMapel = subjectProgress?.totalMapel ?? 0;
  const mapelCompleted = subjectProgress?.mapelCompleted ?? 0;
  const mapelPartial = subjectProgress?.mapelPartial ?? 0;
  const mapelEmpty = subjectProgress?.mapelEmpty ?? 0;
  const mapelMasuk = Math.max(0, totalMapel - mapelEmpty);
  const mapelBelumLengkap = mapelEmpty + mapelPartial;
  const hasProgressData = totalMapel > 0;
  const hasEmptyMapel = hasProgressData && mapelEmpty > 0;
  const hasUnfilledMapel = hasProgressData && mapelBelumLengkap > 0;
  const hasUnassessedFallback = !hasProgressData && unassessedCount > 0;
  const isInputIncomplete = hasUnfilledMapel || hasUnassessedFallback;
  const progressPct = subjectProgress?.percentage ?? 0;
  const isGradingFocusPhase = ['PASCA_ASAS', 'CLASSMEETING', 'LIBUR_RESMI', 'WEEKEND'].includes(phaseCode);

  const sampleIncompleteLabel = useMemo(() => {
    const names =
      (subjectProgress?.emptyMapelNames?.length ?? 0) > 0
        ? subjectProgress!.emptyMapelNames
        : subjectProgress?.partialMapelNames ?? [];
    if (names.length === 0) return '';
    const shown = names.slice(0, 2).join(', ');
    const rest = names.length - 2;
    return rest > 0 ? `${shown}, +${rest} mapel lainnya` : shown;
  }, [subjectProgress]);

  const confirmedAbsent = useMemo(
    () => daftarTidakHadir.filter((s) => s.status !== 'Belum Absen'),
    [daftarTidakHadir]
  );
  const unrecordedList = useMemo(
    () => daftarTidakHadir.filter((s) => s.status === 'Belum Absen'),
    [daftarTidakHadir]
  );

  // Header + CTA + 4 Kartu Prioritas Adaptif Sesuai Fase Sekolah
  const canvasConfig = useMemo<{
    title: string;
    subtitle: string;
    badge: string;
    headerActionLabel: string;
    headerActionTab: WaliKelasTabId | 'cbt_sesi';
    cards: PriorityCardItem[];
  }>(() => {
    const ketuntasanCard: PriorityCardItem = (() => {
      if (remedialCount > 0 && isInputIncomplete) {
        const subtitle =
          hasProgressData && mapelEmpty > 0
            ? `Baru dari ${mapelMasuk}/${totalMapel} mapel yang masuk (${mapelEmpty} mapel masih kosong).`
            : hasProgressData && mapelPartial > 0
            ? `Baru dari ${mapelCompleted}/${totalMapel} mapel lengkap (${mapelPartial} mapel masih proses input).`
            : `Terdeteksi dari nilai yang masuk; masih ada ${unassessedCount} form nilai kosong.`;
        return {
          id: 'ketuntasan',
          title: 'Ketuntasan Nilai (Sementara)',
          value: `${remedialCount} Nilai < KKM`,
          subtitle,
          icon: Radio,
          tone: 'rose',
          ctaLabel: 'Cek Ketuntasan',
          onClick: () => onSelectTab('ketuntasan'),
        };
      }

      if (remedialCount > 0) {
        return {
          id: 'ketuntasan',
          title: 'Ketuntasan Nilai',
          value: `${remedialCount} Nilai Belum Tuntas`,
          subtitle: hasProgressData
            ? `Seluruh ${totalMapel} mapel sudah masuk; ${remedialCount} nilai siswa di bawah KKM.`
            : 'Siswa di rombel ini memiliki nilai di bawah KKM / perlu remedial.',
          icon: Radio,
          tone: 'rose',
          ctaLabel: 'Cek Ketuntasan',
          onClick: () => onSelectTab('ketuntasan'),
        };
      }

      if (isInputIncomplete) {
        const subtitle =
          hasProgressData && mapelEmpty > 0
            ? `Belum terdeteksi remedial, namun ${mapelEmpty} dari ${totalMapel} mapel masih kosong (belum diinput guru).`
            : hasProgressData
            ? `Belum terdeteksi remedial, namun ${mapelPartial} dari ${totalMapel} mapel masih proses input.`
            : `Belum terdeteksi remedial, namun masih ada ${unassessedCount} form nilai siswa yang kosong.`;
        return {
          id: 'ketuntasan',
          title: 'Ketuntasan Nilai',
          value: hasProgressData ? `Menunggu Input (${mapelMasuk}/${totalMapel})` : 'Input Belum Lengkap',
          subtitle,
          icon: AlertTriangle,
          tone: 'amber',
          ctaLabel: hasEmptyMapel ? 'Pantau Mapel Kosong' : 'Cek Ketuntasan',
          onClick: () => onSelectTab(hasEmptyMapel ? 'rapor' : 'ketuntasan'),
        };
      }

      if (isSubjectProgressLoading) {
        return {
          id: 'ketuntasan',
          title: 'Ketuntasan Nilai',
          value: 'Memeriksa...',
          subtitle: 'Memeriksa kelengkapan input nilai mata pelajaran rombel.',
          icon: Radio,
          tone: 'indigo',
          ctaLabel: 'Lihat Radar',
          onClick: () => onSelectTab('ketuntasan'),
        };
      }

      if (hasProgressData) {
        return {
          id: 'ketuntasan',
          title: 'Ketuntasan Nilai',
          value: 'Semua Tuntas',
          subtitle: `Seluruh ${totalMapel} mapel sudah lengkap diinput & tuntas di atas KKM.`,
          icon: Radio,
          tone: 'emerald',
          ctaLabel: 'Lihat Radar',
          onClick: () => onSelectTab('ketuntasan'),
        };
      }

      return {
        id: 'ketuntasan',
        title: 'Ketuntasan Nilai',
        value: 'Belum Ada Nilai',
        subtitle: 'Belum ada data nilai mata pelajaran pada periode terpilih.',
        icon: Radio,
        tone: 'amber',
        ctaLabel: 'Lihat Radar',
        onClick: () => onSelectTab('ketuntasan'),
      };
    })();

    const dapodikCard: PriorityCardItem = {
      id: 'cek-dapodik',
      title: 'Validasi Data Rapor',
      value: dapodikMismatchCount > 0 ? `${dapodikMismatchCount} Data Berbeda` : `${totalSiswa} Siswa`,
      subtitle:
        dapodikMismatchCount > 0
          ? `${dapodikMismatchCount} dari ${totalSiswa} siswa memiliki perbedaan data dengan Dapodik.`
          : 'Pastikan NISN, nama lengkap, dan biodata sesuai Dapodik sebelum cetak.',
      icon: GitCompare,
      tone: dapodikMismatchCount > 0 ? 'amber' : 'indigo',
      ctaLabel: dapodikMismatchCount > 0 ? 'Periksa Selisih' : 'Cek Dapodik',
      onClick: () => onSelectTab('cek-dapodik'),
    };

    const jurnalCard: PriorityCardItem = {
      id: 'jurnal',
      title: 'Jurnal Walas (2 JP)',
      value: `${totalJurnal} Tercatat`,
      subtitle: 'Catatan pembinaan rombel & pengakuan beban kerja 2 JP semester ini.',
      icon: BookOpen,
      tone: totalJurnal === 0 ? 'amber' : 'sky',
      ctaLabel: 'Kelola Jurnal',
      onClick: () => {
        if (onOpenJurnalModal) onOpenJurnalModal();
        else onSelectTab('jurnal');
      },
    };

    const izinCard: PriorityCardItem = {
      id: 'izin',
      title: 'Permohonan Izin',
      value: izinPending > 0 ? `${izinPending} Menunggu` : 'Tidak Ada',
      subtitle:
        izinPending > 0
          ? 'Permohonan izin/sakit siswa menunggu verifikasi wali kelas.'
          : 'Semua pengajuan izin siswa rombel sudah ditindaklanjuti.',
      icon: FileCheck2,
      tone: izinPending > 0 ? 'amber' : 'emerald',
      ctaLabel: izinPending > 0 ? 'Tinjau Izin' : 'Riwayat Izin',
      onClick: () => onSelectTab('izin'),
    };

    const holisticHighCount = holisticEws.filter(
      (s) => s.risk_level === 'HIGH' || (s.risk_score ?? 0) >= 50
    ).length;
    const effectiveEwsCount = holisticEws.length > 0 ? holisticEws.length : ewsAlerts.length;
    const topEwsStudentName = holisticEws[0]?.nama_siswa || ewsAlerts[0]?.nama || 'Siswa';

    const ewsCard: PriorityCardItem = {
      id: 'ews',
      title: 'Siswa At-Risk (EWS)',
      value:
        holisticHighCount > 0
          ? `${holisticHighCount} Kritis`
          : effectiveEwsCount > 0
          ? `${effectiveEwsCount} Kasus`
          : 'Aman (0)',
      subtitle:
        effectiveEwsCount > 0
          ? `${topEwsStudentName}${effectiveEwsCount > 1 ? ` & ${effectiveEwsCount - 1} lainnya` : ''} membutuhkan tindak lanjut pembinaan.`
          : 'Tidak ada peringatan alfa beruntun atau kerawanan kedisiplinan.',
      icon: ShieldAlert,
      tone: holisticHighCount > 0 || effectiveEwsCount > 0 ? 'rose' : 'emerald',
      ctaLabel: effectiveEwsCount > 0 ? 'Buka Analitik EWS' : 'Lihat EWS',
      onClick: () => onSelectTab('analitik'),
    };

    if (phaseCode === 'PASCA_ASAS' || phaseCode === 'CLASSMEETING') {
      return {
        title: `Checklist Kesiapan Rapor • ${rombelLabel}`,
        subtitle:
          'KBM reguler sedang dijeda pasca-ASAS. Fokuskan pengawalan ketuntasan remedial, validasi Dapodik, jurnal pembinaan, dan persiapan cetak rapor.',
        badge: phaseCode === 'CLASSMEETING' ? 'Pasca-ASAS & Classmeeting' : 'Fokus Nilai & Rapor',
        headerActionLabel: 'Buka Cetak Rapor',
        headerActionTab: 'rapor',
        cards: [
          ketuntasanCard,
          dapodikCard,
          jurnalCard,
          {
            id: 'rapor',
            title: 'Kelengkapan Nilai & Rapor',
            value: hasProgressData
              ? `${mapelCompleted}/${totalMapel} Mapel Lengkap`
              : totalSiswa > 0
              ? `${totalSiswa} Rapor`
              : 'Siap Cek',
            subtitle: hasProgressData
              ? mapelEmpty > 0
                ? `${mapelEmpty} mapel kosong${mapelPartial > 0 ? `, ${mapelPartial} proses` : ''} • ${totalSiswa} rapor siswa.`
                : mapelPartial > 0
                ? `${mapelPartial} mapel masih proses input (${progressPct}%) • ${totalSiswa} rapor siswa.`
                : `Seluruh ${totalMapel} mapel lengkap (100%) • Siap cetak ${totalSiswa} rapor.`
              : 'Pantau kelengkapan nilai mapel & cetak rapor semester rombel.',
            icon: Printer,
            tone: hasProgressData ? (mapelEmpty > 0 ? 'amber' : mapelPartial > 0 ? 'indigo' : 'emerald') : 'violet',
            ctaLabel: hasProgressData && mapelBelumLengkap > 0 ? 'Pantau & Colek Guru' : 'Buka Rapor',
            onClick: () => onSelectTab('rapor'),
          },
        ],
      };
    }

    if (isCbtPhase || phaseCode === 'UJIAN_SEKOLAH' || phaseCode === 'UKK') {
      return {
        title: `Pengawalan Ujian Rombel • ${eventName || 'Asesmen CBT'}`,
        subtitle:
          'Pantau kehadiran peserta ujian rombel, tindak lanjuti izin susulan, serta awasi ketuntasan asesmen siswa binaan Anda.',
        badge: phaseCode === 'UKK' ? 'Fase UKK' : 'Fase Ujian',
        headerActionLabel: 'Monitoring CBT',
        headerActionTab: 'cbt_sesi',
        cards: [
          {
            id: 'cbt',
            title: 'Status Ujian Rombel',
            value: 'Aktif Dipantau',
            subtitle: 'Buka ruang monitoring sesi ujian & kehadiran peserta kelas.',
            icon: Laptop,
            tone: 'violet',
            ctaLabel: 'Monitoring CBT',
            onClick: () => navigate('/cbt/sesi'),
          },
          {
            id: 'presensi',
            title: 'Kehadiran Peserta',
            value: totalSiswa > 0 ? `${hadir}/${totalSiswa} Hadir` : '0/0 Hadir',
            subtitle:
              confirmedAbsent.length > 0
                ? `${confirmedAbsent.length} siswa tercatat tidak hadir hari ini.`
                : 'Pantau kehadiran peserta ujian rombel hari ini.',
            icon: UserCheck,
            tone: confirmedAbsent.length > 0 ? 'amber' : 'emerald',
            ctaLabel: 'Cek Presensi',
            onClick: () => onSelectTab('presensi'),
          },
          izinCard,
          ketuntasanCard,
        ],
      };
    }

    if (phaseCode === 'RAMADHAN') {
      return {
        title: `Agenda Pembinaan & Amaliah Ramadhan • ${rombelLabel}`,
        subtitle:
          'Fokus pemantauan pembiasaan karakter 7 KAIH siswa binaan, kegiatan amaliah, dan rekap jurnal pembinaan semester.',
        badge: 'Fase Ramadhan',
        headerActionLabel: 'Monitor 7 KAIH',
        headerActionTab: 'kaih',
        cards: [
          {
            id: 'kaih',
            title: '7 Kebiasaan (KAIH)',
            value: `${totalSiswa} Siswa`,
            subtitle: 'Pantau jurnal ibadah & karakter 7 Kebiasaan Anak Indonesia Hebat.',
            icon: Sparkles,
            tone: 'emerald',
            ctaLabel: 'Buka 7 KAIH',
            onClick: () => onSelectTab('kaih'),
          },
          {
            id: 'kegiatan',
            title: 'Sesi Kegiatan',
            value: 'Pesantren / Amaliah',
            subtitle: 'Lihat kehadiran siswa rombel pada agenda kegiatan Ramadhan.',
            icon: Flag,
            tone: 'indigo',
            ctaLabel: 'Sesi Kegiatan',
            onClick: () => onSelectTab('kegiatan'),
          },
          jurnalCard,
          ketuntasanCard,
        ],
      };
    }

    if (phaseCode === 'PEKAN_P5') {
      return {
        title: `Pendampingan Pekan Projek P5 • ${rombelLabel}`,
        subtitle:
          'KBM reguler dijeda untuk kegiatan projek. Pantau kehadiran kegiatan P5, pembinaan rombel, dan siswa yang butuh perhatian.',
        badge: 'Pekan P5',
        headerActionLabel: 'Sesi Kegiatan',
        headerActionTab: 'kegiatan',
        cards: [
          {
            id: 'kegiatan',
            title: 'Sesi Kegiatan P5',
            value: 'Aktif Berjalan',
            subtitle: 'Rekap keikutsertaan siswa rombel pada sesi projek P5.',
            icon: Flag,
            tone: 'violet',
            ctaLabel: 'Sesi Kegiatan',
            onClick: () => onSelectTab('kegiatan'),
          },
          {
            id: 'presensi',
            title: 'Presensi Rombel',
            value: totalSiswa > 0 ? `${hadir}/${totalSiswa} Hadir` : '0/0 Hadir',
            subtitle: 'Rekap kehadiran harian siswa selama pelaksanaan pekan P5.',
            icon: UserCheck,
            tone: 'emerald',
            ctaLabel: 'Buka Presensi',
            onClick: () => onSelectTab('presensi'),
          },
          jurnalCard,
          ewsCard,
        ],
      };
    }

    if (phaseCode === 'MPLS') {
      return {
        title: `Orientasi & Kelengkapan Rombel Baru • ${rombelLabel}`,
        subtitle:
          'Pastikan seluruh data siswa rombel valid di Dapodik dan struktur pengurus/petugas kelas sudah terbentuk.',
        badge: 'Fase MPLS',
        headerActionLabel: 'Cek Dapodik',
        headerActionTab: 'cek-dapodik',
        cards: [
          {
            id: 'siswa',
            title: 'Data Siswa Rombel',
            value: `${totalSiswa} Siswa`,
            subtitle: `Komposisi ${totalLaki} L / ${totalPerempuan} P • Ruang ${ruang}.`,
            icon: Users,
            tone: 'sky',
            ctaLabel: 'Kelola Siswa',
            onClick: () => onSelectTab('siswa'),
          },
          dapodikCard,
          {
            id: 'struktur',
            title: 'Struktur & Piket',
            value: 'Kepengurusan',
            subtitle: 'Tetapkan ketua kelas, sekretaris, dan petugas presensi kelas.',
            icon: Shield,
            tone: 'emerald',
            ctaLabel: 'Atur Struktur',
            onClick: () => onSelectTab('struktur'),
          },
          {
            id: 'kegiatan',
            title: 'Kegiatan MPLS',
            value: 'Jadwal Orientasi',
            subtitle: 'Pantau presensi kegiatan orientasi siswa baru di rombel.',
            icon: Flag,
            tone: 'violet',
            ctaLabel: 'Sesi Kegiatan',
            onClick: () => onSelectTab('kegiatan'),
          },
        ],
      };
    }

    if (phaseCode === 'LIBUR_RESMI' || phaseCode === 'WEEKEND') {
      return {
        title: `Kesiapan Administrasi Rombel • ${rombelLabel}`,
        subtitle:
          'Tidak ada KBM reguler hari ini. Gunakan tampilan ini untuk memantau progres administrasi, ketuntasan belajar, dan validasi data rombel.',
        badge: phaseCode === 'LIBUR_RESMI' ? 'Libur Resmi' : 'Akhir Pekan',
        headerActionLabel: 'Analitik Kelas',
        headerActionTab: 'analitik',
        cards: [
          ketuntasanCard,
          dapodikCard,
          jurnalCard,
          phase?.kaih_active
            ? {
                id: 'kaih',
                title: '7 Kebiasaan (KAIH)',
                value: `${totalSiswa} Siswa`,
                subtitle: 'Pemantauan pembiasaan karakter siswa selama masa libur/weekend.',
                icon: Sparkles,
                tone: 'emerald',
                ctaLabel: 'Monitor 7 KAIH',
                onClick: () => onSelectTab('kaih'),
              }
            : {
                id: 'analitik',
                title: 'Analitik Rombel',
                value: `${totalSiswa} Siswa`,
                subtitle: 'Tinjau tren kehadiran, kedisiplinan, dan prestasi kelas.',
                icon: Award,
                tone: 'violet',
                ctaLabel: 'Buka Analitik',
                onClick: () => onSelectTab('analitik'),
              },
        ],
      };
    }

    // NORMAL_KBM
    return {
      title: `Kendali Operasional Rombel • ${rombelLabel}`,
      subtitle:
        'Pantau kehadiran KBM hari ini, tindak lanjuti permohonan izin siswa, deteksi dini kerawanan, dan radar ketuntasan nilai kelas.',
      badge: 'Operasional KBM',
      headerActionLabel: 'Analitik Kelas',
      headerActionTab: 'analitik',
      cards: [
        {
          id: 'presensi',
          title: 'Presensi Harian',
          value: totalSiswa > 0 ? `${hadir}/${totalSiswa} Hadir` : '0/0 Hadir',
          subtitle:
            totalSiswa > 0
              ? `Tingkat kehadiran hari ini ${Math.round(rateKehadiran)}%.`
              : 'Belum ada data siswa pada rombel ini.',
          icon: UserCheck,
          tone: rateKehadiran >= 90 ? 'emerald' : 'amber',
          ctaLabel: 'Detail Presensi',
          onClick: () => onSelectTab('presensi'),
        },
        izinCard,
        ewsCard,
        ketuntasanCard,
      ],
    };
  }, [
    phaseCode,
    phase?.kaih_active,
    isCbtPhase,
    eventName,
    rombelLabel,
    totalSiswa,
    totalLaki,
    totalPerempuan,
    ruang,
    hadir,
    rateKehadiran,
    confirmedAbsent.length,
    izinPending,
    ewsAlerts,
    holisticEws,
    totalJurnal,
    remedialCount,
    unassessedCount,
    totalMapel,
    mapelCompleted,
    mapelPartial,
    mapelEmpty,
    mapelMasuk,
    mapelBelumLengkap,
    hasProgressData,
    hasEmptyMapel,
    isInputIncomplete,
    isSubjectProgressLoading,
    dapodikMismatchCount,
    progressPct,
    onSelectTab,
    onOpenJurnalModal,
    navigate,
  ]);

  // Quick Action Items (Khusus Mobile/Tablet < lg)
  const actionItems: HubActionItem[] = [
    {
      id: 'izin',
      label: 'Setujui Izin',
      icon: FileCheck2,
      iconColorClass: 'text-amber-600 dark:text-amber-400',
      badge: izinPending > 0 ? izinPending : undefined,
      onClick: () => onSelectTab('izin'),
    },
    {
      id: 'presensi',
      label: 'Presensi Rombel',
      icon: Users,
      iconColorClass: 'text-indigo-600 dark:text-indigo-400',
      badge: !isKbmPausedPhase && confirmedAbsent.length > 0 ? confirmedAbsent.length : undefined,
      onClick: () => onSelectTab('presensi'),
    },
    {
      id: 'ketuntasan',
      label: 'Ketuntasan',
      icon: Radio,
      iconColorClass: remedialCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-purple-600 dark:text-purple-400',
      badge: remedialCount > 0 ? remedialCount : undefined,
      onClick: () => onSelectTab('ketuntasan'),
    },
    {
      id: 'jurnal',
      label: 'Jurnal Walas',
      icon: BookOpen,
      iconColorClass: 'text-blue-600 dark:text-blue-400',
      onClick: () => {
        if (onOpenJurnalModal) onOpenJurnalModal();
        else onSelectTab('jurnal');
      },
    },
    {
      id: 'deteksi',
      label: 'Deteksi Dini',
      icon: ShieldAlert,
      iconColorClass: 'text-rose-600 dark:text-rose-400',
      badge: ewsAlerts.length > 0 ? ewsAlerts.length : undefined,
      onClick: () => onSelectTab('deteksi'),
    },
    {
      id: 'disiplin',
      label: 'Pelanggaran',
      icon: AlertTriangle,
      iconColorClass: 'text-amber-600 dark:text-amber-400',
      onClick: () => onSelectTab('disiplin'),
    },
    {
      id: 'siswa',
      label: 'Data Siswa',
      icon: GraduationCap,
      iconColorClass: 'text-sky-600 dark:text-sky-400',
      onClick: () => onSelectTab('siswa'),
    },
    {
      id: 'struktur',
      label: 'Struktur Kelas',
      icon: Shield,
      iconColorClass: 'text-indigo-600 dark:text-indigo-400',
      onClick: () => onSelectTab('struktur'),
    },
    {
      id: 'rapor',
      label: 'Cetak Rapor',
      icon: Award,
      iconColorClass: 'text-violet-600 dark:text-violet-400',
      onClick: () => onSelectTab('rapor'),
    },
    {
      id: 'prestasi',
      label: 'Prestasi Siswa',
      icon: Award,
      iconColorClass: 'text-emerald-600 dark:text-emerald-400',
      onClick: () => onSelectTab('prestasi'),
    },
    {
      id: 'cbt_monitoring',
      label: 'Monitoring CBT',
      icon: Laptop,
      iconColorClass: 'text-violet-600 dark:text-violet-400',
      onClick: () => navigate('/cbt/sesi'),
    },
  ];

  // Prioritas Pembinaan & EWS (100% Data Nyata)
  const priorityLogs = useMemo(() => {
    const rows: Array<{
      id: string;
      title: string;
      desc: string;
      badge: string;
      isWarning: boolean;
      tone?: 'rose' | 'amber' | 'emerald';
      onClick?: () => void;
    }> = [];

    if (izinPending > 0) {
      rows.push({
        id: 'izin-pending',
        title: `${izinPending} Permohonan Izin / Sakit Masuk`,
        desc: 'Menunggu peninjauan surat keterangan dan persetujuan wali kelas.',
        badge: 'Terkini',
        isWarning: true,
        tone: 'rose',
        onClick: () => onSelectTab('izin'),
      });
    }

    if (hasUnfilledMapel && (isGradingFocusPhase || remedialCount > 0)) {
      rows.push({
        id: 'unfilled-mapel-priority',
        title:
          mapelEmpty > 0
            ? `${mapelEmpty} dari ${totalMapel} Mapel Belum Input Nilai`
            : `${mapelPartial} dari ${totalMapel} Mapel Belum Lengkap`,
        desc:
          mapelEmpty > 0
            ? `Belum masuk radar ketuntasan${sampleIncompleteLabel ? ` (${sampleIncompleteLabel})` : ''}. Koordinasikan dengan guru mapel terkait.`
            : `Sebagian nilai siswa belum terisi lengkap${sampleIncompleteLabel ? ` (${sampleIncompleteLabel})` : ''}.`,
        badge: mapelEmpty > 0 ? 'Belum Input' : 'Belum Lengkap',
        isWarning: true,
        tone: 'amber',
        onClick: () => onSelectTab('rapor'),
      });
    }

    if (remedialCount > 0 && isGradingFocusPhase) {
      rows.push({
        id: 'remedial-priority',
        title: isInputIncomplete
          ? `${remedialCount} Nilai < KKM (Sementara)`
          : `${remedialCount} Nilai Siswa Perlu Ketuntasan`,
        desc:
          hasProgressData && mapelBelumLengkap > 0
            ? `Baru terhitung dari ${mapelMasuk}/${totalMapel} mapel yang sudah masuk; ${mapelEmpty > 0 ? `${mapelEmpty} mapel masih kosong` : `${mapelPartial} mapel masih proses`}.`
            : hasUnassessedFallback
            ? `Baru terhitung dari nilai yang masuk; masih ada ${unassessedCount} form nilai belum diisi.`
            : 'Tinjau mata pelajaran yang masih memiliki nilai di bawah KKM sebelum pleno rapor.',
        badge: isInputIncomplete ? 'Sementara' : 'Prioritas',
        isWarning: true,
        tone: 'rose',
        onClick: () => onSelectTab('ketuntasan'),
      });
    }

    if (holisticEws.length > 0) {
      const highRiskEws = holisticEws.filter((s) => s.risk_level === 'HIGH' || (s.risk_score ?? 0) >= 50);
      const belumBkCount = highRiskEws.filter(
        (s) => (s.bk_active_count || 0) === 0 && (s.bk_referral_pending_count || 0) === 0
      ).length;
      const streakCount = holisticEws.filter((s) => s.alpa_streak >= 2).length;

      rows.push({
        id: 'holistic-ews-summary',
        title:
          highRiskEws.length > 0
            ? `${highRiskEws.length} Siswa Prioritas EWS Kritis (dari ${holisticEws.length} pantauan)`
            : `${holisticEws.length} Siswa Masuk Pantauan EWS Kelas`,
        desc: `${belumBkCount > 0 ? `${belumBkCount} belum ditangani BK • ` : ''}${streakCount > 0 ? `${streakCount} streak alpa ≥ 2 hr • ` : ''}Klik untuk WA Ortu, Pembinaan Walas, atau Rujuk BK.`,
        badge: highRiskEws.length > 0 ? 'Kritis' : 'Pantau EWS',
        isWarning: true,
        tone: highRiskEws.length > 0 ? 'rose' : 'amber',
        onClick: () => onSelectTab('analitik'),
      });

      holisticEws.slice(0, 3).forEach((s) => {
        const signals: string[] = [];
        if (s.total_alpa > 0) signals.push(`${s.total_alpa} hr alpa`);
        if (s.alpa_streak >= 2) signals.push(`streak ${s.alpa_streak} hr`);
        if ((s.mapel_merah_count || 0) > 0) signals.push(`${s.mapel_merah_count} merah`);
        if ((s.pelanggaran_poin || 0) > 0) signals.push(`${s.pelanggaran_poin} pt`);

        const statusBadge =
          (s.bk_active_count || 0) > 0
            ? 'BK Aktif'
            : (s.bk_referral_pending_count || 0) > 0
            ? 'Dirujuk BK'
            : (s.walas_pembinaan_count || 0) > 0
            ? 'Dibina Walas'
            : 'Belum BK';

        rows.push({
          id: `holistic-ews-${s.siswa_id}`,
          title: `${s.nama_siswa}${typeof s.risk_score === 'number' ? ` • Skor ${s.risk_score}/100` : ''}`,
          desc: `${signals.length > 0 ? `${signals.join(' • ')} — ` : ''}${s.recommended_action}`,
          badge: statusBadge,
          isWarning: true,
          tone: statusBadge === 'BK Aktif' || statusBadge === 'Dirujuk BK' ? 'emerald' : s.risk_level === 'HIGH' ? 'rose' : 'amber',
          onClick: () => onSelectTab('analitik'),
        });
      });
    } else {
      ewsAlerts.slice(0, 4).forEach((alert, idx) => {
        rows.push({
          id: `ews-${alert.siswaId || idx}`,
          title: `${alert.nama} (${alert.kategoriRisk || `${alert.alfaCount}x Alfa`})`,
          desc: `Rekomendasi: ${alert.rekomendasi || 'Koordinasi BK / Orang Tua'}`,
          badge: 'At-Risk',
          isWarning: true,
          tone: 'rose',
          onClick: () => onSelectTab('deteksi'),
        });
      });
    }

    if (rows.length === 0) {
      rows.push({
        id: 'all-clear',
        title: 'Rombel dalam Kondisi Terkendali',
        desc: 'Tidak ada peringatan EWS atau antrean izin siswa yang tertunda saat ini.',
        badge: 'Aman',
        isWarning: false,
        tone: 'emerald',
        onClick: () => onSelectTab('analitik'),
      });
    }

    return rows;
  }, [
    izinPending,
    remedialCount,
    holisticEws,
    unassessedCount,
    totalMapel,
    mapelEmpty,
    mapelPartial,
    mapelMasuk,
    mapelBelumLengkap,
    hasProgressData,
    hasUnfilledMapel,
    hasUnassessedFallback,
    isInputIncomplete,
    isGradingFocusPhase,
    sampleIncompleteLabel,
    ewsAlerts,
    onSelectTab,
  ]);

  // Ringkasan Administrasi & Kondisi Rombel (100% Data Nyata, Nol Hardcoded Dummy)
  const rombelSummaryRows = useMemo(() => {
    const kbmDesc = kbmAktif?.adaSesiAktif
      ? `Sedang berlangsung: ${kbmAktif.jadwalSaatIni?.mapel || 'Mapel'} (${kbmAktif.jadwalSaatIni?.namaGuru || 'Pengajar'})`
      : isKbmPausedPhase
      ? `KBM reguler sedang dijeda sesuai fase ${canvasConfig.badge}.`
      : 'Tidak ada sesi KBM berlangsung saat ini.';

    const rows: Array<{
      id: string;
      title: string;
      desc: string;
      badge: string;
      badgeTone?: 'slate' | 'amber' | 'rose' | 'emerald';
      onClick: () => void;
    }> = [
      {
        id: 'status-kbm',
        title: kbmAktif?.adaSesiAktif
          ? `KBM Aktif: ${kbmAktif.jadwalSaatIni?.mapel || 'Mapel'}`
          : isKbmPausedPhase
          ? 'Status KBM Rombel (Fase Khusus)'
          : 'Status Pembelajaran Rombel',
        desc: kbmDesc,
        badge: kbmAktif?.adaSesiAktif ? 'Live' : canvasConfig.badge,
        badgeTone: 'slate',
        onClick: () => onSelectTab('presensi'),
      },
    ];

    if (hasProgressData) {
      rows.push({
        id: 'summary-kelengkapan-mapel',
        title: 'Kelengkapan Input Nilai Mapel',
        desc:
          mapelEmpty > 0
            ? `${mapelCompleted} lengkap • ${mapelPartial} proses • ${mapelEmpty} mapel masih kosong dari ${totalMapel} mapel.`
            : mapelPartial > 0
            ? `${mapelCompleted} lengkap • ${mapelPartial} mapel masih proses input dari ${totalMapel} mapel.`
            : `Seluruh ${totalMapel} mata pelajaran rombel telah lengkap diinput (100%).`,
        badge: `${mapelCompleted}/${totalMapel} Mapel`,
        badgeTone: mapelEmpty > 0 || mapelPartial > 0 ? 'amber' : 'emerald',
        onClick: () => onSelectTab('rapor'),
      });
    }

    const ketuntasanRow = (() => {
      if (remedialCount > 0 && isInputIncomplete) {
        return {
          desc: `${remedialCount} nilai < KKM (baru dari ${
            hasProgressData
              ? `${mapelMasuk}/${totalMapel} mapel masuk; ${mapelEmpty > 0 ? `${mapelEmpty} mapel kosong` : `${mapelPartial} proses`}`
              : `nilai masuk; ${unassessedCount} form kosong`
          }).`,
          badge: `${remedialCount} Sementara`,
          badgeTone: 'rose' as const,
        };
      }
      if (remedialCount > 0) {
        return {
          desc: `${remedialCount} catatan nilai siswa perlu pendampingan / remedial.`,
          badge: `${remedialCount} Kasus`,
          badgeTone: 'rose' as const,
        };
      }
      if (isInputIncomplete) {
        return {
          desc: `Belum ada nilai < KKM, namun ${
            hasProgressData ? `${mapelBelumLengkap} dari ${totalMapel} mapel belum lengkap diinput` : `${unassessedCount} form nilai masih kosong`
          }.`,
          badge: 'Belum Lengkap',
          badgeTone: 'amber' as const,
        };
      }
      if (isSubjectProgressLoading) {
        return {
          desc: 'Memeriksa kelengkapan nilai mata pelajaran rombel...',
          badge: 'Memuat',
          badgeTone: 'slate' as const,
        };
      }
      if (hasProgressData) {
        return {
          desc: 'Seluruh nilai dari semua mata pelajaran tercatat lengkap & tuntas di atas KKM.',
          badge: 'Tuntas',
          badgeTone: 'emerald' as const,
        };
      }
      return {
        desc: 'Belum ada data nilai mata pelajaran yang tercatat pada periode ini.',
        badge: 'Belum Ada',
        badgeTone: 'slate' as const,
      };
    })();

    rows.push(
      {
        id: 'summary-ketuntasan',
        title: 'Ketuntasan Belajar Rombel',
        desc: ketuntasanRow.desc,
        badge: ketuntasanRow.badge,
        badgeTone: ketuntasanRow.badgeTone,
        onClick: () => onSelectTab('ketuntasan'),
      },
      {
        id: 'summary-jurnal',
        title: 'Beban Kerja Pembinaan Walas (2 JP)',
        desc: `Total ${totalJurnal} jurnal pembinaan kelas tercatat pada semester ini.`,
        badge: `${totalJurnal} Jurnal`,
        badgeTone: 'slate',
        onClick: () => (onOpenJurnalModal ? onOpenJurnalModal() : onSelectTab('jurnal')),
      },
      {
        id: 'summary-disiplin-prestasi',
        title: 'Catatan Disiplin & Prestasi',
        desc: `${totalPelanggaran} catatan pelanggaran • ${totalPrestasi} catatan prestasi semester ini.`,
        badge: totalPelanggaran > 0 ? `${totalPelanggaran} Kasus` : `${totalPrestasi} Prestasi`,
        badgeTone: totalPelanggaran > 0 ? 'rose' : 'slate',
        onClick: () => onSelectTab(totalPelanggaran > 0 ? 'disiplin' : 'prestasi'),
      },
      {
        id: 'summary-komposisi',
        title: `Komposisi Siswa ${rombelLabel}`,
        desc: `${totalSiswa} siswa (${totalLaki} L / ${totalPerempuan} P) • Ruang ${ruang}.`,
        badge: `${totalSiswa} Siswa`,
        badgeTone: 'slate',
        onClick: () => onSelectTab('siswa'),
      }
    );

    return rows;
  }, [
    kbmAktif,
    isKbmPausedPhase,
    canvasConfig.badge,
    remedialCount,
    unassessedCount,
    totalMapel,
    mapelCompleted,
    mapelPartial,
    mapelEmpty,
    mapelMasuk,
    mapelBelumLengkap,
    hasProgressData,
    isInputIncomplete,
    isSubjectProgressLoading,
    totalJurnal,
    totalPelanggaran,
    totalPrestasi,
    rombelLabel,
    totalSiswa,
    totalLaki,
    totalPerempuan,
    ruang,
    onSelectTab,
    onOpenJurnalModal,
  ]);

  if (isLoading && !data) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-44 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <div className="h-48 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          <div className="h-48 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Historical Mode Alert (jika masa lampau) */}
      {isHistorical && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300 truncate">
                Mode Arsip Historis (Masa Lampau)
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 truncate">
                Data rombel periode {data?.academicContext?.tahunPelajaranNama || 'TP'} - {data?.academicContext?.semesterNama || 'Sem'}. Seluruh formulir berstatus Read-Only.
              </p>
            </div>
          </div>
          <Badge variant="outline" className="bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-300 shrink-0 text-[10px]">
            Read-Only
          </Badge>
        </div>
      )}

      {/* Action Hub Wali Kelas: Siswa Binaan Belum Tuntas Biodata */}
      {!isHistorical && walasBiodataAction && (
        <div
          className={cn(
            'rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs',
            walasBiodataAction.urgency === 'CRITICAL'
              ? 'border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/30'
              : 'border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30'
          )}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                walasBiodataAction.urgency === 'CRITICAL'
                  ? 'bg-rose-600 text-white'
                  : 'bg-amber-500 text-white'
              )}
            >
              <AlertTriangle size={18} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/70 border border-amber-200/80 dark:border-amber-800 text-amber-700 dark:text-amber-300">
                  Action Hub Wali Kelas
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                  {walasBiodataAction.badgeText}
                </span>
              </div>
              <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 leading-snug">
                {walasBiodataAction.title}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {walasBiodataAction.subtitle}
              </p>
              {walasBiodataAction.progress && (
                <div className="flex items-center gap-2 pt-0.5 max-w-xs">
                  <div className="h-1.5 flex-1 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        walasBiodataAction.urgency === 'CRITICAL' ? 'bg-rose-500' : 'bg-amber-500'
                      )}
                      style={{ width: `${walasBiodataAction.progress.percent}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                    {walasBiodataAction.progress.label}
                  </span>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('siswa')}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            <span>Lihat Siswa Binaan</span>
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* 1. KANVAS DINAMIS BERBASIS FASE SEKOLAH (PHASE-AWARE WALAS OVERVIEW) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Sparkles size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 tracking-tight">
                  {canvasConfig.title}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/70">
                  {canvasConfig.badge}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {canvasConfig.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              canvasConfig.headerActionTab === 'cbt_sesi'
                ? navigate('/cbt/sesi')
                : onSelectTab(canvasConfig.headerActionTab)
            }
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <span>{canvasConfig.headerActionLabel}</span>
            <ChevronRight size={13} />
          </button>
        </div>

        {/* 4 Kartu Prioritas Kontekstual Fase */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {canvasConfig.cards.map((card) => {
            const t = TONE_MAP[card.tone];
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className={cn(
                  'text-left rounded-2xl border p-3.5 transition-all hover:shadow-sm cursor-pointer flex flex-col justify-between gap-2.5',
                  t.box
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                      {card.title}
                    </div>
                    <div className={cn('text-lg font-black mt-0.5 leading-tight', t.val)}>
                      {card.value}
                    </div>
                  </div>
                  <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0', t.icon)}>
                    <Icon size={15} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-3">
                    {card.subtitle}
                  </p>
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-800 dark:text-slate-100">
                    <span>{card.ctaLabel}</span>
                    <ChevronRight size={12} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Peringatan Kelengkapan Nilai Mapel (Agar Angka Ketuntasan Tidak Disalahartikan Selesai Total) */}
        {hasEmptyMapel && (isGradingFocusPhase || remedialCount > 0) && (
          <div className="rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <p className="text-[11px] sm:text-xs text-amber-900 dark:text-amber-200 leading-snug">
                <span className="font-extrabold">Perhatian Kelengkapan Nilai:</span>{' '}
                Angka ketuntasan baru berasal dari{' '}
                <span className="font-bold">{mapelMasuk} dari {totalMapel} mapel</span> yang sudah menginput nilai.
                Masih ada <span className="font-bold">{mapelEmpty} mapel kosong</span>
                {sampleIncompleteLabel ? ` (${sampleIncompleteLabel})` : ''} yang belum masuk radar remedial.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('rapor')}
              className="self-start sm:self-center inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors shrink-0 cursor-pointer"
            >
              <span>Pantau Mapel</span>
              <ChevronRight size={12} />
            </button>
          </div>
        )}
      </div>

      {/* 2. PINTASAN AKSI OPERASIONAL (Khusus Mobile/Tablet — Desktop sudah punya Sidebar Kiri) */}
      <HubCard className="lg:hidden" bodyClassName="py-2.5 sm:py-3 px-2 sm:px-3">
        <HubActionGrid items={actionItems} variant="slider" />
      </HubCard>

      {/* 3. FEED PRESENSI CERDAS (Sembunyikan daftar "Belum Absen" saat KBM dijeda/libur kecuali ada ketidakhadiran nyata) */}
      {(!isKbmPausedPhase || isCbtPhase || confirmedAbsent.length > 0) && (
        confirmedAbsent.length > 0 ? (
          <HubCard
            title={`Tidak Hadir (${confirmedAbsent.length})`}
            actionLabel="Presensi >"
            onAction={() => onSelectTab('presensi')}
            noPadding
          >
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {confirmedAbsent.map((s) => {
                const isAlfa = s.status === 'Alpha' || s.status === 'Alfa';
                const isSakit = s.status === 'Sakit';

                const cleanSubtitle =
                  s.alasan && s.alasan !== '-'
                    ? s.alasan
                    : isAlfa
                    ? 'Tanpa keterangan'
                    : isSakit
                    ? 'Surat dokter'
                    : 'Izin keluarga';

                return (
                  <HubListRow
                    key={s.siswaId}
                    title={s.nama}
                    subtitle={cleanSubtitle}
                    icon={isAlfa ? ShieldAlert : isSakit ? Clock : FileCheck2}
                    iconColorClass={
                      isAlfa
                        ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                        : isSakit
                        ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                        : 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                    }
                    rightBadge={
                      <span
                        className={cn(
                          'text-[10px] font-bold px-2 py-0.5 rounded-full leading-none',
                          isAlfa
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : isSakit
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                        )}
                      >
                        {s.status}
                      </span>
                    }
                    onClick={() => onSelectTab('presensi')}
                  />
                );
              })}
            </div>
            {unrecordedList.length > 0 && (
              <div className="px-4 py-2 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>+ {unrecordedList.length} siswa belum tercatat presensi hari ini</span>
                <button
                  type="button"
                  onClick={() => onSelectTab('presensi')}
                  className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Lengkapi &gt;
                </button>
              </div>
            )}
          </HubCard>
        ) : unrecordedList.length > 0 ? (
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Clock size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Presensi Rombel Belum Lengkap ({hadir}/{totalSiswa} Hadir)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {unrecordedList.length} siswa belum tercatat status kehadirannya untuk hari ini.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('presensi')}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
            >
              Buka Presensi &gt;
            </button>
          </div>
        ) : totalSiswa > 0 && hadir > 0 ? (
          <div className="flex items-center justify-between p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/50 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <UserCheck size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  Seluruh Siswa Hadir Lengkap
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                  Tingkat kehadiran rombel 100% pada jam KBM hari ini.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('presensi')}
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer"
            >
              Detail &gt;
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0">
                <Clock size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Presensi KBM Hari Ini Belum Dimulai
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Belum ada catatan presensi rombel untuk tanggal ini.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('presensi')}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
            >
              Buka Presensi &gt;
            </button>
          </div>
        )
      )}

      {/* 4. DUA KOLOM BAWAH: PRIORITAS PEMBINAAN & EWS + RINGKASAN ADMINISTRASI ROMBEL (100% DATA NYATA) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Kolom 1: Prioritas Pembinaan & EWS */}
        <HubCard
          title="Prioritas Pembinaan & EWS"
          actionLabel="Analitik EWS >"
          onAction={() => onSelectTab('analitik')}
          noPadding
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {priorityLogs.map((item) => {
              const effectiveTone = item.tone || (item.isWarning ? 'rose' : 'emerald');
              const RowIcon =
                effectiveTone === 'amber'
                  ? AlertTriangle
                  : effectiveTone === 'rose'
                  ? ShieldAlert
                  : CheckCircle2;
              return (
                <HubListRow
                  key={item.id}
                  title={item.title}
                  subtitle={item.desc}
                  icon={RowIcon}
                  iconColorClass={
                    effectiveTone === 'amber'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                      : effectiveTone === 'rose'
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                      : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  }
                  onClick={item.onClick}
                  rightBadge={
                    <span
                      className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded',
                        effectiveTone === 'amber'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold'
                          : effectiveTone === 'rose'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400 font-bold'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      )}
                    >
                      {item.badge}
                    </span>
                  }
                />
              );
            })}
          </div>
        </HubCard>

        {/* Kolom 2: Ringkasan Administrasi & Rombel */}
        <HubCard
          title="Ringkasan Administrasi Rombel"
          actionLabel="Analitik >"
          onAction={() => onSelectTab('analitik')}
          noPadding
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {rombelSummaryRows.map((row) => (
              <HubListRow
                key={row.id}
                title={row.title}
                subtitle={row.desc}
                onClick={row.onClick}
                rightBadge={
                  <span
                    className={cn(
                      'text-[10px] font-semibold px-1.5 py-0.5 rounded',
                      row.badgeTone === 'amber'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold'
                        : row.badgeTone === 'rose'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 font-bold'
                        : row.badgeTone === 'emerald'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-bold'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {row.badge}
                  </span>
                }
              />
            ))}
          </div>
        </HubCard>
      </div>
    </div>
  );
});

WalasBerandaTab.displayName = 'WalasBerandaTab';
