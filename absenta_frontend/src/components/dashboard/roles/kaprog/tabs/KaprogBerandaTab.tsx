import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Users,
  FileText,
  Award,
  CalendarCheck,
  Briefcase,
  Layers,
  Wrench,
  GraduationCap,
  ShieldAlert,
  Printer,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  ClipboardCheck,
  Scale,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { HubCard, HubListRow } from '@/components/ui/hub';
import { ShopeeQuickActionSlider } from '@/components/common/ShopeeQuickActionSlider';
import { useSchoolPhase } from '@/hooks/useSchoolPhase';
import { useCbtOperationMode, isCbtEventExpired } from '@/components/cbt/cbtModeHelper';
import { cn } from '@/lib/utils';
import type {
  KaprogTabId,
  KelasKehadiranItem,
  SiswaAtRiskItem,
  PelanggaranSiswaItem,
  GuruProduktifItem,
} from '../types';

export interface KaprogBerandaTabProps {
  jurusanNama?: string;
  jurusanKode?: string;
  penilaianStatus: {
    totalSiswaPkl: number;
    sudahDinilaiDudi?: number;
    belumDinilaiDudi?: number;
    sudahSidang?: number;
    belumSidang?: number;
  };
  tpStatus: {
    totalMitra: number;
    filledMitra: number;
    pendingMitra: number;
    completionPercentage: number;
  };
  belumNilaiDudiCount?: number;
  belumSidangCount?: number;
  kelasKehadiranList?: KelasKehadiranItem[];
  atRiskStudents?: SiswaAtRiskItem[];
  pelanggaranList?: PelanggaranSiswaItem[];
  guruProduktifList?: GuruProduktifItem[];
  saranaCounts?: {
    total: number;
    dipinjam: number;
    rusak: number;
  };
  isReadOnly?: boolean;
  onOpenPenempatan?: () => void;
  onOpenStrukturKelas?: () => void;
  onOpenRekapNilai?: () => void;
  onOpenMonitoringPkl?: () => void;
  onSelectTab?: (tabId: KaprogTabId) => void;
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

export const KaprogBerandaTab: React.FC<KaprogBerandaTabProps> = React.memo(({
  jurusanNama = 'Program Keahlian',
  jurusanKode,
  penilaianStatus,
  tpStatus,
  belumNilaiDudiCount: propBelumNilaiDudi,
  belumSidangCount: propBelumSidang,
  kelasKehadiranList = [],
  atRiskStudents = [],
  pelanggaranList = [],
  guruProduktifList = [],
  saranaCounts = { total: 0, dipinjam: 0, rusak: 0 },
  isReadOnly = false,
  onOpenPenempatan,
  onOpenStrukturKelas,
  onOpenRekapNilai,
  onOpenMonitoringPkl,
  onSelectTab,
}) => {
  const navigate = useNavigate();
  const { phase } = useSchoolPhase();
  const { activeEvent, eventName } = useCbtOperationMode();

  const phaseCode = phase?.primary_phase || 'NORMAL_KBM';
  const isCbtPhase = Boolean(activeEvent) && !isCbtEventExpired(activeEvent) && phaseCode !== 'LIBUR_RESMI';
  const isKbmPausedPhase =
    isCbtPhase ||
    ['PASCA_ASAS', 'CLASSMEETING', 'LIBUR_RESMI', 'WEEKEND', 'PEKAN_P5', 'MPLS', 'RAMADHAN', 'UKK', 'UJIAN_SEKOLAH'].includes(phaseCode);

  const goTab = (tabId: KaprogTabId) => {
    if (onSelectTab) onSelectTab(tabId);
  };

  // Agregat Riil PKL
  const totalSiswaPkl = Number(penilaianStatus?.totalSiswaPkl || 0);
  const sudahDinilaiDudi = Number(penilaianStatus?.sudahDinilaiDudi || 0);
  const belumNilaiDudi =
    propBelumNilaiDudi !== undefined
      ? Number(propBelumNilaiDudi)
      : Math.max(0, totalSiswaPkl - sudahDinilaiDudi);
  const sudahSidang = Number(penilaianStatus?.sudahSidang || 0);
  const belumSidang =
    propBelumSidang !== undefined
      ? Number(propBelumSidang)
      : Math.max(0, totalSiswaPkl - sudahSidang);

  const dudiPct = totalSiswaPkl > 0 ? Math.round((sudahDinilaiDudi / totalSiswaPkl) * 100) : 0;
  const sidangPct = totalSiswaPkl > 0 ? Math.round((sudahSidang / totalSiswaPkl) * 100) : 0;
  const tpPct = Number(tpStatus?.completionPercentage || 0);

  // Agregat Riil Rombel, Guru Produktif & Pelanggaran
  const totalRombel = kelasKehadiranList.length;
  const totalSiswaJurusan = useMemo(
    () => kelasKehadiranList.reduce((acc, k) => acc + Number(k.totalSiswa || 0), 0),
    [kelasKehadiranList]
  );
  const pklRombelCount = useMemo(
    () => kelasKehadiranList.filter((k) => k.isPkl || Number(k.pklCount || 0) > 0).length,
    [kelasKehadiranList]
  );
  const kelasXiiCount = useMemo(
    () =>
      kelasKehadiranList.filter((k) => {
        const t = String(k.tingkat || '').toUpperCase().trim();
        return t === '12' || t === 'XII';
      }).length,
    [kelasKehadiranList]
  );

  const guruTodayList = useMemo(
    () => guruProduktifList.filter((g) => g.isToday),
    [guruProduktifList]
  );
  const guruActiveOrDoneCount = useMemo(
    () =>
      guruTodayList.filter(
        (g) => g.sessionStatus === 'BERLANGSUNG' || g.sessionStatus === 'SELESAI'
      ).length,
    [guruTodayList]
  );
  const openPelanggaranCount = useMemo(
    () => pelanggaranList.filter((p) => p.status !== 'SELESAI').length,
    [pelanggaranList]
  );

  // 1. Kanvas Prioritas Adaptif Fase Kejuruan (100% Data Nyata)
  const canvasConfig = useMemo<{
    title: string;
    subtitle: string;
    badge: string;
    ctaLabel: string;
    onCta: () => void;
    cards: PriorityCardItem[];
  }>(() => {
    const jurusanTitle = jurusanKode ? `${jurusanNama} (${jurusanKode})` : jurusanNama;

    const tpCard: PriorityCardItem = {
      id: 'tp_mitra',
      title: 'Kesiapan TP Mitra',
      value: `${tpPct}% (${tpStatus.filledMitra}/${tpStatus.totalMitra})`,
      subtitle:
        tpStatus.pendingMitra > 0
          ? `${tpStatus.pendingMitra} mitra industri belum memiliki rumusan TP PKL.`
          : 'Seluruh mitra PKL jurusan sudah memiliki deskripsi TP.',
      icon: FileText,
      tone: tpStatus.pendingMitra > 0 ? 'amber' : 'emerald',
      ctaLabel: tpStatus.pendingMitra > 0 ? 'Lengkapi TP' : 'Lihat Mitra',
      onClick: () => goTab('pkl'),
    };

    const nilaiDudiCard: PriorityCardItem = {
      id: 'nilai_dudi',
      title: 'Penilaian DUDI PKL',
      value: totalSiswaPkl > 0 ? `${sudahDinilaiDudi}/${totalSiswaPkl} Siswa` : '0 Siswa PKL',
      subtitle:
        belumNilaiDudi > 0
          ? `${belumNilaiDudi} siswa PKL belum menerima nilai dari pembimbing industri.`
          : totalSiswaPkl > 0
          ? 'Seluruh nilai industri siswa PKL sudah masuk.'
          : 'Belum ada peserta PKL aktif pada periode terpilih.',
      icon: Building2,
      tone: belumNilaiDudi > 0 ? 'rose' : 'emerald',
      ctaLabel: belumNilaiDudi > 0 ? 'Cek Nilai DUDI' : 'Rekap Nilai',
      onClick: () => (onOpenRekapNilai ? onOpenRekapNilai() : goTab('nilai_pkl')),
    };

    const sidangCard: PriorityCardItem = {
      id: 'sidang_pkl',
      title: 'Sidang & Uji PKL',
      value: totalSiswaPkl > 0 ? `${sudahSidang}/${totalSiswaPkl} Tuntas` : 'Belum Ada Data',
      subtitle:
        belumSidang > 0
          ? `${belumSidang} siswa belum selesai sidang atau belum diinput nilai penguji.`
          : 'Penilaian sidang PKL jurusan sudah lengkap.',
      icon: Scale,
      tone: belumSidang > 0 ? 'indigo' : 'emerald',
      ctaLabel: belumSidang > 0 ? 'Ploting / Nilai' : 'Lihat Sidang',
      onClick: () => goTab(belumSidang > 0 ? 'ploting_penguji' : 'nilai_pkl'),
    };

    const saranaCard: PriorityCardItem = {
      id: 'sarana_lab',
      title: 'Sarana Lab & Bengkel',
      value: `${saranaCounts.total} Unit`,
      subtitle:
        saranaCounts.rusak > 0
          ? `${saranaCounts.rusak} alat rusak / perbaikan • ${saranaCounts.dipinjam} dipinjam.`
          : `${saranaCounts.dipinjam} sedang dipinjam • kondisi lab/bengkel aman.`,
      icon: Wrench,
      tone: saranaCounts.rusak > 0 ? 'rose' : 'sky',
      ctaLabel: 'Kelola Sarana',
      onClick: () => goTab('sarana'),
    };

    const atRiskCard: PriorityCardItem = {
      id: 'at_risk',
      title: 'Presensi At-Risk',
      value: atRiskStudents.length > 0 ? `${atRiskStudents.length} Siswa` : 'Aman (0)',
      subtitle:
        atRiskStudents.length > 0
          ? `${atRiskStudents[0]?.nama || 'Siswa'} (${atRiskStudents[0]?.kelas || '-'}) perlu tindak lanjut.`
          : 'Tingkat kedisiplinan presensi siswa jurusan terkendali.',
      icon: ShieldAlert,
      tone: atRiskStudents.length > 0 ? 'rose' : 'emerald',
      ctaLabel: 'Detail Presensi',
      onClick: () => goTab('kehadiran'),
    };

    const guruCard: PriorityCardItem = {
      id: 'guru_produktif',
      title: 'Guru Produktif',
      value:
        !isKbmPausedPhase && guruTodayList.length > 0
          ? `${guruActiveOrDoneCount}/${guruTodayList.length} Sesi`
          : `${guruProduktifList.length} Pengajar`,
      subtitle:
        isKbmPausedPhase
          ? `Terdaftar ${guruProduktifList.length} guru produktif • KBM reguler dijeda.`
          : guruTodayList.length > 0
          ? `${guruTodayList.length} sesi KBM produktif terjadwal hari ini.`
          : `${guruProduktifList.length} guru produktif pada kompetensi keahlian ini.`,
      icon: Users,
      tone: 'sky',
      ctaLabel: 'Monitor Guru',
      onClick: () => goTab('guru'),
    };

    const raporCard: PriorityCardItem = {
      id: 'rapor_jurusan',
      title: 'Rapor & Leger Jurusan',
      value: totalRombel > 0 ? `${totalRombel} Rombel` : 'Siap Cek',
      subtitle: `${totalSiswaJurusan} siswa kejuruan siap dipantau kelulusan & rapornya.`,
      icon: Printer,
      tone: 'violet',
      ctaLabel: 'Buka Rapor',
      onClick: () => goTab('rapor'),
    };

    if (phaseCode === 'PASCA_ASAS' || phaseCode === 'CLASSMEETING') {
      return {
        title: `Pusat Kesiapan Akhir Semester • ${jurusanTitle}`,
        subtitle:
          'KBM reguler dijeda pasca-ASAS. Fokuskan penuntasan penilaian PKL, rumusan TP mitra industri, dan kesiapan rapor rombel kejuruan.',
        badge: phaseCode === 'CLASSMEETING' ? 'Pasca-ASAS & Classmeeting' : 'Fokus Rapor & PKL',
        ctaLabel: 'Buka Rapor Jurusan',
        onCta: () => goTab('rapor'),
        cards: [nilaiDudiCard, sidangCard, tpCard, raporCard],
      };
    }

    if (phaseCode === 'UKK' || phaseCode === 'UJIAN_SEKOLAH' || isCbtPhase) {
      return {
        title: `Pengawalan Uji Kompetensi & Asesmen • ${jurusanTitle}`,
        subtitle:
          phaseCode === 'UKK'
            ? 'Pastikan kesiapan sertifikat UKK kelas XII, kelayakan peralatan bengkel, dan daftar penguji kejuruan.'
            : `Pantau kesiapan asesmen ${eventName || 'CBT'} rombel kejuruan serta ketersediaan perangkat lab.`,
        badge: phaseCode === 'UKK' ? 'Fase UKK' : 'Fase Asesmen',
        ctaLabel: 'Manajemen UKK',
        onCta: () => goTab('ukk'),
        cards: [
          {
            id: 'ukk_card',
            title: 'Uji Kompetensi (UKK)',
            value: kelasXiiCount > 0 ? `${kelasXiiCount} Kelas XII` : 'Kelola Sertifikat',
            subtitle: 'Kelola penguji industri & pencetakan sertifikat uji kompetensi.',
            icon: Award,
            tone: 'violet',
            ctaLabel: 'Buka UKK',
            onClick: () => goTab('ukk'),
          },
          saranaCard,
          guruCard,
          atRiskCard,
        ],
      };
    }

    if (phaseCode === 'LIBUR_RESMI' || phaseCode === 'WEEKEND' || phaseCode === 'RAMADHAN' || phaseCode === 'PEKAN_P5') {
      const badgeMap: Record<string, string> = {
        LIBUR_RESMI: 'Libur Resmi',
        WEEKEND: 'Akhir Pekan',
        RAMADHAN: 'Fase Ramadhan',
        PEKAN_P5: 'Pekan P5',
      };
      return {
        title: `Radar Administrasi Kejuruan • ${jurusanTitle}`,
        subtitle:
          'KBM reguler sedang tidak berjalan. Tinjau progres penilaian PKL, rumusan TP mitra industri, dan inventaris bengkel/lab.',
        badge: badgeMap[phaseCode] || 'Fase Khusus',
        ctaLabel: 'Analitik Jurusan',
        onCta: () => goTab('analitik'),
        cards: [tpCard, nilaiDudiCard, saranaCard, raporCard],
      };
    }

    if (phaseCode === 'MPLS') {
      return {
        title: `Kesiapan Rombel & Bengkel Awal Semester • ${jurusanTitle}`,
        subtitle:
          'Pastikan data siswa jurusan, struktur kelas, dan ketersediaan peralatan praktik bengkel siap menyambut tahun ajaran.',
        badge: 'Fase MPLS',
        ctaLabel: 'Struktur Kelas',
        onCta: () => (onOpenStrukturKelas ? onOpenStrukturKelas() : goTab('siswa')),
        cards: [
          {
            id: 'siswa_jurusan',
            title: 'Siswa & Rombel',
            value: `${totalSiswaJurusan} Siswa`,
            subtitle: `Tersebar di ${totalRombel} rombel binaan kejuruan.`,
            icon: GraduationCap,
            tone: 'indigo',
            ctaLabel: 'Lihat Siswa',
            onClick: () => goTab('siswa'),
          },
          {
            id: 'struktur_kelas',
            title: 'Struktur Rombel',
            value: `${totalRombel} Kelas`,
            subtitle: 'Atur wali kelas, ketua kelas, dan petugas absensi kelas.',
            icon: Layers,
            tone: 'emerald',
            ctaLabel: 'Atur Struktur',
            onClick: () => (onOpenStrukturKelas ? onOpenStrukturKelas() : goTab('siswa')),
          },
          saranaCard,
          guruCard,
        ],
      };
    }

    // NORMAL_KBM
    return {
      title: `Kendali Operasional Kejuruan • ${jurusanTitle}`,
      subtitle:
        'Ringkasan langsung penempatan & nilai PKL, aktivitas guru produktif di bengkel/lab, serta pemantauan presensi siswa jurusan.',
      badge: 'Operasional KBM',
      ctaLabel: 'Analitik Jurusan',
      onCta: () => goTab('analitik'),
      cards: [
        {
          id: 'siswa_pkl_overview',
          title: 'Siswa & Mitra PKL',
          value: `${totalSiswaPkl} Siswa`,
          subtitle: `${tpStatus.totalMitra} mitra DUDI • ${pklRombelCount} rombel peserta PKL.`,
          icon: Briefcase,
          tone: 'indigo',
          ctaLabel: 'Manajemen PKL',
          onClick: () => goTab('pkl'),
        },
        guruCard,
        tpCard,
        atRiskCard,
      ],
    };
  }, [
    jurusanNama,
    jurusanKode,
    phaseCode,
    isCbtPhase,
    isKbmPausedPhase,
    eventName,
    tpStatus.filledMitra,
    tpStatus.totalMitra,
    tpStatus.pendingMitra,
    tpPct,
    totalSiswaPkl,
    sudahDinilaiDudi,
    belumNilaiDudi,
    sudahSidang,
    belumSidang,
    saranaCounts.total,
    saranaCounts.dipinjam,
    saranaCounts.rusak,
    atRiskStudents,
    guruProduktifList.length,
    guruTodayList.length,
    guruActiveOrDoneCount,
    totalRombel,
    totalSiswaJurusan,
    pklRombelCount,
    kelasXiiCount,
    onOpenRekapNilai,
    onOpenStrukturKelas,
  ]);

  // 2. Prioritas Tindak Lanjut Jurusan (100% Data Nyata & Clickable)
  const actionQueue = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      desc: string;
      badge: string;
      tone: 'rose' | 'amber' | 'indigo';
      onClick: () => void;
    }> = [];

    if (tpStatus.pendingMitra > 0) {
      items.push({
        id: 'tp-pending',
        title: `${tpStatus.pendingMitra} Mitra Industri Perlu Rumusan TP`,
        desc: 'Lengkapi Tujuan Pembelajaran agar format nilai DUDI dan rapor PKL siap dicetak.',
        badge: 'Wajib TP',
        tone: 'amber',
        onClick: () => goTab('pkl'),
      });
    }

    if (belumNilaiDudi > 0) {
      items.push({
        id: 'dudi-ungraded',
        title: `${belumNilaiDudi} Siswa PKL Belum Dinilai DUDI`,
        desc: `Baru ${sudahDinilaiDudi} dari ${totalSiswaPkl} peserta PKL yang nilainya masuk.`,
        badge: 'Nilai PKL',
        tone: 'rose',
        onClick: () => (onOpenRekapNilai ? onOpenRekapNilai() : goTab('nilai_pkl')),
      });
    }

    if (belumSidang > 0) {
      items.push({
        id: 'sidang-pending',
        title: `${belumSidang} Siswa Belum Sidang / Nilai Penguji`,
        desc: 'Periksa penjadwalan penguji dan kelengkapan nilai sidang PKL jurusan.',
        badge: 'Sidang PKL',
        tone: 'indigo',
        onClick: () => goTab('ploting_penguji'),
      });
    }

    if (atRiskStudents.length > 0) {
      const sample = atRiskStudents.slice(0, 2).map((s) => `${s.nama} (${s.kelas})`).join(', ');
      items.push({
        id: 'at-risk-presensi',
        title: `${atRiskStudents.length} Siswa Terdeteksi Presensi At-Risk`,
        desc: `Teratas: ${sample}. Perlu koordinasi dengan wali kelas & BK.`,
        badge: 'Presensi',
        tone: 'rose',
        onClick: () => goTab('kehadiran'),
      });
    }

    if (saranaCounts.rusak > 0) {
      items.push({
        id: 'sarana-rusak',
        title: `${saranaCounts.rusak} Peralatan Lab / Bengkel Rusak`,
        desc: 'Tinjau inventaris sarana jurusan yang membutuhkan perbaikan.',
        badge: 'Sarana',
        tone: 'amber',
        onClick: () => goTab('sarana'),
      });
    }

    if (openPelanggaranCount > 0) {
      items.push({
        id: 'pelanggaran-open',
        title: `${openPelanggaranCount} Catatan Disiplin Siswa Masih Proses`,
        desc: 'Pantau penanganan kasus pelanggaran kejuruan bersama wali kelas & BK.',
        badge: 'Disiplin',
        tone: 'amber',
        onClick: () => goTab('pelanggaran'),
      });
    }

    return items;
  }, [
    tpStatus.pendingMitra,
    belumNilaiDudi,
    sudahDinilaiDudi,
    totalSiswaPkl,
    belumSidang,
    atRiskStudents,
    saranaCounts.rusak,
    openPelanggaranCount,
    onOpenRekapNilai,
  ]);

  const progressBars = useMemo(
    () => [
      {
        id: 'prog-tp',
        label: 'Formulasi TP Mitra DUDI',
        detail: `${tpStatus.filledMitra} / ${tpStatus.totalMitra} mitra`,
        pct: tpPct,
        color: tpPct >= 100 ? 'bg-emerald-500' : 'bg-indigo-600',
        onClick: () => goTab('pkl'),
      },
      {
        id: 'prog-dudi',
        label: 'Penilaian DUDI PKL',
        detail: `${sudahDinilaiDudi} / ${totalSiswaPkl} siswa`,
        pct: dudiPct,
        color: dudiPct >= 100 ? 'bg-emerald-500' : 'bg-sky-500',
        onClick: () => (onOpenRekapNilai ? onOpenRekapNilai() : goTab('nilai_pkl')),
      },
      {
        id: 'prog-sidang',
        label: 'Sidang & Nilai Penguji PKL',
        detail: `${sudahSidang} / ${totalSiswaPkl} siswa`,
        pct: sidangPct,
        color: sidangPct >= 100 ? 'bg-emerald-500' : 'bg-violet-500',
        onClick: () => goTab('nilai_pkl'),
      },
    ],
    [tpStatus.filledMitra, tpStatus.totalMitra, tpPct, sudahDinilaiDudi, totalSiswaPkl, dudiPct, sudahSidang, sidangPct, onOpenRekapNilai]
  );

  return (
    <div className="space-y-4">
      {/* 1. KANVAS PRIORITAS DINAMIS KEJURUAN (PHASE-AWARE) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Sparkles size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 tracking-tight">
                  {canvasConfig.title}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70">
                  {canvasConfig.badge}
                </span>
                {isReadOnly && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    Arsip Historis
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {canvasConfig.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={canvasConfig.onCta}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <span>{canvasConfig.ctaLabel}</span>
            <ChevronRight size={13} />
          </button>
        </div>

        {/* 4 Kartu Metrik Prioritas Real-Data */}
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
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-2">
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
      </div>

      {/* 2. PINTASAN CEPAT (Khusus Mobile/Tablet — Desktop sudah punya Sidebar Kiri) */}
      <Card noPadding className="lg:hidden p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 space-y-3">
        <div className="flex items-center justify-between gap-2.5">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Pintasan Cepat
          </h3>
        </div>

        <ShopeeQuickActionSlider
          items={[
            {
              id: 'tp',
              title: 'Formulasi TP',
              icon: FileText,
              color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
              onClick: () => goTab('pkl'),
            },
            {
              id: 'monitoring-pkl',
              title: 'Monitoring PKL',
              icon: CalendarCheck,
              color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
              onClick: () => (onOpenMonitoringPkl ? onOpenMonitoringPkl() : goTab('presensi_pkl')),
            },
            {
              id: 'rekap-nilai',
              title: 'Rekap Nilai PKL',
              icon: Award,
              color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
              onClick: () => (onOpenRekapNilai ? onOpenRekapNilai() : goTab('nilai_pkl')),
            },
            {
              id: 'penempatan',
              title: 'Penempatan Siswa',
              icon: Briefcase,
              color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
              onClick: () => (onOpenPenempatan ? onOpenPenempatan() : goTab('ploting_pkl')),
            },
            {
              id: 'struktur-kelas',
              title: 'Struktur Kelas',
              icon: Layers,
              color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400',
              onClick: () => (onOpenStrukturKelas ? onOpenStrukturKelas() : goTab('siswa')),
            },
            {
              id: 'ukk',
              title: 'Sertifikat UKK',
              icon: Award,
              color: 'bg-violet-50 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400',
              onClick: () => goTab('ukk'),
            },
            {
              id: 'tracer',
              title: 'Tracer Study',
              icon: GraduationCap,
              color: 'bg-cyan-50 dark:bg-cyan-950/70 text-cyan-600 dark:text-cyan-400',
              onClick: () => navigate('/hubin/tracer'),
            },
          ]}
        />
      </Card>

      {/* 3. DUA MODUL OPERASIONAL INTI (100% DATA NYATA) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Kolom Kiri: Prioritas Tindak Lanjut Jurusan */}
        <HubCard
          title="Prioritas Tindak Lanjut Jurusan"
          actionLabel="Analitik >"
          onAction={() => goTab('analitik')}
          noPadding
        >
          {actionQueue.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {actionQueue.map((item) => (
                <HubListRow
                  key={item.id}
                  title={item.title}
                  subtitle={item.desc}
                  icon={item.tone === 'rose' ? ShieldAlert : item.tone === 'amber' ? AlertTriangle : ClipboardCheck}
                  iconColorClass={
                    item.tone === 'rose'
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                      : item.tone === 'amber'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                      : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                  }
                  onClick={item.onClick}
                  rightBadge={
                    <span
                      className={cn(
                        'text-[10px] font-bold px-2 py-0.5 rounded-full leading-none',
                        item.tone === 'rose'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : item.tone === 'amber'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      )}
                    >
                      {item.badge}
                    </span>
                  }
                />
              ))}
            </div>
          ) : (
            <div className="p-5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Operasional Jurusan Terkendali
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Rumusan TP, nilai PKL, presensi rombel, dan sarana bengkel dalam kondisi baik.
                </p>
              </div>
            </div>
          )}
        </HubCard>

        {/* Kolom Kanan: Progres Kesiapan PKL, Lab & Guru Produktif (Data Nyata) */}
        <HubCard
          title="Progres Kesiapan PKL, Lab & KBM"
          actionLabel="Nilai PKL >"
          onAction={() => (onOpenRekapNilai ? onOpenRekapNilai() : goTab('nilai_pkl'))}
          bodyClassName="space-y-3.5"
        >
          {/* Progress Bar Nyata PKL */}
          <div className="space-y-2.5">
            {progressBars.map((bar) => (
              <button
                key={bar.id}
                type="button"
                onClick={bar.onClick}
                className="w-full text-left group cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    {bar.label}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {bar.detail} ({bar.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={cn('h-full rounded-full transition-all duration-300', bar.color)}
                    style={{ width: `${Math.min(100, Math.max(0, bar.pct))}%` }}
                  />
                </div>
              </button>
            ))}
          </div>

          {/* KBM Produktif Hari Ini (Jika Aktif & Ada Sesi) atau Ringkasan Lab/Guru Nyata */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            {!isKbmPausedPhase && guruTodayList.length > 0 ? (
              <>
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <span>Sesi Produktif Hari Ini ({guruTodayList.length})</span>
                  <button
                    type="button"
                    onClick={() => goTab('guru')}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline normal-case cursor-pointer"
                  >
                    Semua Guru &gt;
                  </button>
                </div>
                <div className="space-y-1.5">
                  {guruTodayList.slice(0, 3).map((g) => (
                    <div
                      key={g.id}
                      onClick={() => goTab('guru')}
                      className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                          {g.mapel}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {g.nama} • {g.waktuRentang || g.jamHariIni}{g.ruang ? ` • ${g.ruang}` : ''}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0',
                          g.sessionStatus === 'BERLANGSUNG'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : g.sessionStatus === 'SELESAI'
                            ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                            : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                        )}
                      >
                        {g.sessionStatus || g.status}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => goTab('sarana')}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Sarana Bengkel
                  </div>
                  <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                    {saranaCounts.total} Alat ({saranaCounts.rusak} Rusak)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => goTab('guru')}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Guru Produktif
                  </div>
                  <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                    {guruProduktifList.length} Pengajar Kejuruan
                  </div>
                </button>
              </div>
            )}
          </div>
        </HubCard>
      </div>

      {/* 4. MODUL MATRIKS ROMBEL JURUSAN (100% DATA NYATA DARI BACKEND) */}
      {kelasKehadiranList.length > 0 && (
        <HubCard
          title={`Matriks Rombel Jurusan (${totalRombel} Kelas • ${totalSiswaJurusan} Siswa)`}
          actionLabel="Presensi Kelas >"
          onAction={() => goTab('kehadiran')}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {kelasKehadiranList.map((k) => {
              const isPklClass = Boolean(k.isPkl || (k.pklCount || 0) > 0);
              const pct = k.persentaseHadir ?? (k.totalSiswa > 0 ? Math.round((k.hadirCount / k.totalSiswa) * 100) : 0);
              return (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => goTab(isPklClass ? 'presensi_pkl' : 'kehadiran')}
                  className="text-left p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:shadow-xs transition-all cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                      {k.namaKelas}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {isPklClass && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                          PKL{k.pklCount ? ` (${k.pklCount})` : ''}
                        </span>
                      )}
                      {!isKbmPausedPhase && !isPklClass && (
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[10px] font-bold',
                            pct >= 90
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          )}
                        >
                          {pct}%
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Walas: {k.waliKelas || '-'}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 pt-0.5">
                    <span>{k.totalSiswa} Siswa</span>
                    {!isKbmPausedPhase && !isPklClass ? (
                      <span>
                        H:{k.hadirCount} • S:{k.sakitCount} • I:{k.izinCount} • A:{k.alfaCount}
                      </span>
                    ) : (
                      <span>{isPklClass ? 'Penempatan Industri' : canvasConfig.badge}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </HubCard>
      )}
    </div>
  );
});

KaprogBerandaTab.displayName = 'KaprogBerandaTab';
