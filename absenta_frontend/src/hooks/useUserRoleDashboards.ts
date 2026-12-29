import { useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { 
  Award, 
  Users, 
  FileText, 
  BookOpen, 
  ShieldAlert, 
  Briefcase, 
  HeartHandshake, 
  GraduationCap, 
  Building2, 
  Wrench, 
  Compass, 
  PiggyBank, 
  ShieldCheck, 
  ScanLine,
  Medal,
  Moon 
} from 'lucide-react';
import { useAuth } from './useAuth';
import { useCapabilities } from './useCapabilities';
import { useMyPengujiSidang } from './useMyPengujiSidang';
import { 
  type MobileBottomSubItem, 
} from '@/config/bottomNavEcosystems.config';

export interface UserRoleDashboardItem extends MobileBottomSubItem {
  code: string;
  category: 'kontrol' | 'akademik' | 'kesiswaan';
  description?: string;
  tabKey: string;
}

/**
 * 🏛️ Single Source of Truth: Daftar Jabatan & Ekosistem Peran Pengguna
 * 
 * Mengonsolidasikan seluruh evaluasi hak akses jabatan struktural guru & staf
 * agar konsisten di semua perangkat (BottomNav, Drawer HP, Divisi Switcher, Desktop).
 */
export function useUserRoleDashboards() {
  const { user } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const {
    isAdmin: isAdminFromCaps,
    isKaprog,
    kaprogJurusan,
    isWaliKelas: isWaliKelasFromCaps,
    isTU,
    isTUKepala,
    isTUKepegawaian,
    isTUPersuratan,
    isTUKeuangan,
    isTUSarpras,
    isKurikulum,
    isKesiswaan,
    isHubin,
    isBpbk,
    isBkk,
    isSarpras,
    isToolman,
    isKabeng,
    isPembinaEskul,
    isPelatihEskul,
    isKetarunaan,
    isPembinaDhuha,
    isKoperasi,
    isBendaharaBos,
    isBendaharaBopd,
    isBendahara,
    isGerbang,
    isPiketGuru,
    isKepsek,
    can,
  } = useCapabilities();

  const { isPengujiSidang } = useMyPengujiSidang();

  const guruProfile = user?.guru_profile;
  const rawRole = typeof user?.role === 'string' ? user.role : (user?.role as Record<string, unknown>)?.name;
  const roleName = String(rawRole || '').toUpperCase();
  const isAdminRole = Boolean(isAdminFromCaps || roleName === 'ADMIN' || roleName === 'SUPERADMIN');
  const jenisPtk = String(guruProfile?.jenis_ptk || (user?.guru_profile as Record<string, unknown>)?.jenis_ptk || (user as Record<string, unknown>)?.jenis_ptk || '').toUpperCase();
  const isTuStaff = isTU || roleName === 'TU' || jenisPtk === 'TENAGA_KEPENDIDIKAN' || (guruProfile?.is_tu ?? false);
  const isPendidik = !isTuStaff && !isKepsek && (jenisPtk === 'PENDIDIK' || (!jenisPtk && (roleName === 'GURU' || Boolean((user as Record<string, unknown>)?.isTeacher) || Boolean(guruProfile) || isWaliKelasFromCaps)));

  // Pembimbing PKL: Murni hanya untuk guru yang ter-ploting di penempatan siswa PKL aktif
  const isPembimbingPkl = !isKepsek && (
    (typeof (guruProfile as Record<string, unknown>)?.active_pkl_count === 'number' && Number((guruProfile as Record<string, unknown>).active_pkl_count) > 0) ||
    (typeof (user?.guru_profile as Record<string, unknown>)?.active_pkl_count === 'number' && Number((user?.guru_profile as Record<string, unknown>).active_pkl_count) > 0) ||
    (Boolean((guruProfile as Record<string, unknown>)?.is_pembimbing_pkl) && Number((guruProfile as Record<string, unknown>)?.active_pkl_count ?? 1) > 0) ||
    (Boolean((user?.guru_profile as Record<string, unknown>)?.is_pembimbing_pkl) && Number((user?.guru_profile as Record<string, unknown>).active_pkl_count ?? 1) > 0)
  );

  const isPureGerbangStaff = roleName === 'GERBANG' || roleName === 'PETUGAS_GERBANG' || (isGerbang && !isPendidik && !isAdminRole && !isKepsek && !isKurikulum);
  const hasGerbangDuty = isGerbang || isPureGerbangStaff || (
    !isAdminRole && !isKurikulum && !isKepsek && (
      can('attendance.gate.scan') ||
      can('attendance.gate.tap.entry') ||
      can('dashboard.view.gerbang')
    )
  );

  const isWaliKelas = isWaliKelasFromCaps || !!guruProfile?.wali_kelas_di?.id || !!(user?.guru_profile as Record<string, unknown>)?.wali_kelas_di;
  const waliKelasNama = guruProfile?.wali_kelas_di?.nama_kelas || ((user?.guru_profile as Record<string, unknown>)?.wali_kelas_di as Record<string, unknown>)?.nama_kelas || '';

  // Dynamic TU Tab Label & Badge
  const tuTabMeta = useMemo(() => {
    if (isTUKepala) return { label: 'Tata Usaha', shortLabel: 'TU', badge: 'KOR TU' };
    if (isTUKepegawaian) return { label: 'TU Kepegawaian', shortLabel: 'Kepegawaian', badge: 'DAPODIK' };
    if (isTUPersuratan) return { label: 'TU Persuratan', shortLabel: 'Persuratan', badge: 'SURAT' };
    if (isTUKeuangan) return { label: 'TU Keuangan', shortLabel: 'Keuangan', badge: 'SPP' };
    if (isTUSarpras) return { label: 'TU Sarpras & Logistik', shortLabel: 'Logistik', badge: 'KIB' };
    return { label: 'Tata Usaha', shortLabel: 'TU', badge: 'TU' };
  }, [isTUKepala, isTUKepegawaian, isTUPersuratan, isTUKeuangan, isTUSarpras]);

  // Evaluasi Tunggal Daftar Jabatan Pengguna (Single Source of Truth)
  const roleDashboards = useMemo<UserRoleDashboardItem[]>(() => {
    const list: UserRoleDashboardItem[] = [];

    // 1. Kepala Sekolah
    if (isAdminRole && !isKepsek) {
      list.push({
        id: 'dash-kepsek',
        code: 'KEPSEK',
        tabKey: 'kepsek',
        label: 'Kepala Sekolah',
        shortLabel: 'Kepsek',
        description: 'Monitoring Eksekutif & 6 Pilar Sekolah',
        icon: Award,
        targetPath: '/dashboard?tab=kepsek',
        color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
        roleEcosystem: 'kepsek',
        category: 'kontrol',
      });
    }

    // 2. Ketua Program Keahlian / Jurusan
    if (isKaprog || isAdminRole) {
      list.push({
        id: 'dash-kaprog',
        code: 'KAPROG',
        tabKey: 'kaprog',
        label: 'Jurusan',
        shortLabel: 'Jurusan',
        description: 'Manajemen Kejuruan, UKK & Portofolio',
        icon: Award,
        targetPath: '/dashboard?tab=kaprog&subtab=beranda',
        color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
        roleEcosystem: 'kaprog',
        category: 'akademik',
      });
    }

    // 3. Wali Kelas
    if (isWaliKelas || isAdminRole) {
      list.push({
        id: 'dash-walas',
        code: 'WALAS',
        tabKey: 'binaan',
        label: 'Wali Kelas',
        shortLabel: 'Walas',
        description: 'Presensi, Rekap Nilai & Cetak Rapor',
        icon: Users,
        targetPath: '/dashboard?tab=binaan&subtab=ringkasan',
        color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
        roleEcosystem: 'walas',
        category: 'akademik',
      });
    }

    // 4. Tata Usaha
    if (isTuStaff || isTU || isAdminRole) {
      list.push({
        id: 'dash-tu',
        code: 'TU',
        tabKey: 'kepegawaian',
        label: tuTabMeta.label || 'Tata Usaha',
        shortLabel: tuTabMeta.shortLabel || 'TU',
        description: 'Kepegawaian, Persuratan & Rekapitulasi',
        icon: FileText,
        targetPath: '/dashboard?tab=kepegawaian&subtab=beranda',
        color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
        badge: tuTabMeta.badge || 'TU',
        roleEcosystem: 'tu',
        category: 'kontrol',
      });
    }

    // 5. Kurikulum
    if (isKurikulum || isAdminRole || can('curriculum.view') || can('curriculum.manage')) {
      list.push({
        id: 'dash-kurikulum',
        code: 'KURIKULUM',
        tabKey: 'kurikulum',
        label: 'Kurikulum',
        shortLabel: 'Kurikulum',
        description: 'Jadwal Mengajar, Delegasi KBM & Bank Soal',
        icon: BookOpen,
        targetPath: '/dashboard?tab=kurikulum',
        color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
        roleEcosystem: 'kurikulum',
        category: 'akademik',
      });
    }

    // 6. Kesiswaan
    if (isKesiswaan || isAdminRole || can('kesiswaan.view') || can('kesiswaan.manage')) {
      list.push({
        id: 'dash-kesiswaan',
        code: 'KESISWAAN',
        tabKey: 'kesiswaan',
        label: 'Kesiswaan',
        shortLabel: 'Kesiswaan',
        description: 'Kedisiplinan, Poin Pelanggaran & Rekap Presensi',
        icon: ShieldAlert,
        targetPath: '/dashboard?tab=kesiswaan',
        color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400',
        roleEcosystem: 'kesiswaan',
        category: 'kesiswaan',
      });
    }

    // 7. Hubin & Kemitraan DUDI (Struktural Manajemen Sekolah)
    if (isHubin || isAdminRole || can('hubin.view') || can('hubin.manage') || can('dashboard.view.hubin')) {
      list.push({
        id: 'dash-hubin',
        code: 'HUBIN',
        tabKey: 'hubin',
        label: 'Hubin',
        shortLabel: 'Hubin',
        description: 'Kemitraan Industri, MoU & Monitoring PKL',
        icon: Briefcase,
        targetPath: '/dashboard?tab=hubin',
        color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
        roleEcosystem: 'hubin',
        category: 'akademik',
      });
    }

    // 8. Bimbingan Konseling (BPBK)
    if (isBpbk || isAdminRole || can('bpbk.view') || can('bpbk.manage')) {
      list.push({
        id: 'dash-bk',
        code: 'BPBK',
        tabKey: 'bpbk',
        label: 'BP/BK',
        shortLabel: 'BP/BK',
        description: 'Konseling Siswa, EWS & Home Visit',
        icon: HeartHandshake,
        targetPath: '/dashboard?tab=bpbk',
        color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400',
        roleEcosystem: 'bpbk',
        category: 'kesiswaan',
      });
    }

    // 9. Bursa Kerja Khusus (BKK)
    if (isBkk || isHubin || isAdminRole || can('bkk.view') || can('bkk.manage')) {
      list.push({
        id: 'dash-bkk',
        code: 'BKK',
        tabKey: 'bkk',
        label: 'BKK',
        shortLabel: 'BKK',
        description: 'Tracer Study Alumni & Lowongan Kerja',
        icon: GraduationCap,
        targetPath: '/dashboard?tab=bkk',
        color: 'bg-cyan-50 dark:bg-cyan-950/70 text-cyan-600 dark:text-cyan-400',
        roleEcosystem: 'bkk',
        category: 'kesiswaan',
      });
    }

    // 10. Sarana Prasarana
    if (isSarpras || isKabeng || isToolman || isAdminRole || can('sarpras.view') || can('sarpras.manage')) {
      list.push({
        id: 'dash-sarpras',
        code: 'SARPRAS',
        tabKey: 'sarpras',
        label: 'Sarpras',
        shortLabel: 'Sarpras',
        description: 'Inventarisasi Aset, Ruangan & Logistik',
        icon: Building2,
        targetPath: '/dashboard?tab=sarpras',
        color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400',
        roleEcosystem: 'sarpras',
        category: 'kontrol',
      });
    }

    // 11. Toolman / Teknisi Bengkel
    if ((isToolman || isKabeng || isAdminRole || can('sarpras.view') || can('sarpras.manage')) && !isKepsek) {
      list.push({
        id: 'dash-toolman',
        code: 'TOOLMAN',
        tabKey: 'toolman',
        label: 'Toolman',
        shortLabel: 'Toolman',
        description: 'Peminjaman Alat Praktik & Perawatan Bengkel',
        icon: Wrench,
        targetPath: '/dashboard?tab=toolman',
        color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
        roleEcosystem: 'toolman',
        category: 'kontrol',
      });
    }

    // 12. Pembina & Pelatih Guru Internal Ekstrakurikuler
    if ((isPembinaEskul || isPelatihEskul || isKesiswaan || isAdminRole || can('kesiswaan.view') || can('kesiswaan.manage')) && !isKepsek) {
      list.push({
        id: 'dash-ekskul',
        code: 'EKSKUL',
        tabKey: 'ekskul',
        label: 'Ekstrakurikuler',
        shortLabel: 'Ekskul',
        description: 'Presensi Eskul & Rekap Prestasi Siswa',
        icon: Compass,
        targetPath: '/dashboard?tab=ekskul',
        color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
        roleEcosystem: 'ekskul',
        category: 'kesiswaan',
      });
    }

    // 12B. Tim Ketarunaan
    if ((isKetarunaan || isKesiswaan || isAdminRole) && !isKepsek) {
      list.push({
        id: 'dash-ketarunaan',
        code: 'KETARUNAAN',
        tabKey: 'ketarunaan',
        label: 'Ketarunaan',
        shortLabel: 'Ketarunaan',
        description: 'Disiplin Taruna, Peleton & Korps Pembina',
        icon: Medal,
        targetPath: '/dashboard?tab=ketarunaan',
        color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400',
        roleEcosystem: 'ketarunaan',
        category: 'kesiswaan',
      });
    }

    // 12C. Pembiasaan Dhuha
    if ((isPembinaDhuha || isKesiswaan || isAdminRole) && !isKepsek) {
      list.push({
        id: 'dash-dhuha',
        code: 'DHUHA',
        tabKey: 'dhuha',
        label: 'Dhuha',
        shortLabel: 'Dhuha',
        description: 'Pembiasaan Sholat Dhuha & Jamaah Rombel',
        icon: Moon,
        targetPath: '/dashboard?tab=dhuha',
        color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
        roleEcosystem: 'dhuha',
        category: 'kesiswaan',
      });
    }

    // 13. Pembimbing PKL
    if (isPembimbingPkl && !isKepsek) {
      list.push({
        id: 'dash-pembimbing-pkl',
        code: 'PKL',
        tabKey: 'pembimbing_pkl',
        label: 'Pembimbing PKL',
        shortLabel: 'Bimbing PKL',
        description: 'Monitoring Kehadiran & Jurnal PKL Siswa',
        icon: Briefcase,
        targetPath: '/dashboard?tab=pembimbing_pkl',
        color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400',
        roleEcosystem: 'pembimbing_pkl',
        category: 'akademik',
      });
    }

    // 14. Koperasi & Unit Produksi
    if (isKoperasi || isAdminRole || can('coop.pos.access') || can('coop.manage')) {
      list.push({
        id: 'dash-koperasi',
        code: 'KOPERASI',
        tabKey: 'koperasi',
        label: 'Koperasi',
        shortLabel: 'Koperasi',
        description: 'Kasir POS, Tabungan & Keuangan Anggota',
        icon: PiggyBank,
        targetPath: '/cooperative/pos',
        color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
        roleEcosystem: 'koperasi',
        category: 'kontrol',
      });
    }

    // 14b. Bendahara BOS / BOPD (Langsung di bawah Kepala Sekolah)
    if (isBendahara || isBendaharaBos || isBendaharaBopd || isAdminRole || isKepsek || can('dashboard.view.bendahara')) {
      const bendaharaLabel =
        isBendaharaBos && !isBendaharaBopd && !isAdminRole && !isKepsek
          ? 'Bendahara BOS'
          : isBendaharaBopd && !isBendaharaBos && !isAdminRole && !isKepsek
            ? 'Bendahara BOPD'
            : 'Bendahara BOS/BOPD';
      const bendaharaShort =
        isBendaharaBos && !isBendaharaBopd && !isAdminRole && !isKepsek
          ? 'BOS'
          : isBendaharaBopd && !isBendaharaBos && !isAdminRole && !isKepsek
            ? 'BOPD'
            : 'BOS/BOPD';
      list.push({
        id: 'dash-bendahara',
        code: isBendaharaBopd && !isBendaharaBos ? 'BENDAHARA_BOPD' : 'BENDAHARA_BOS',
        tabKey: 'bendahara',
        label: bendaharaLabel,
        shortLabel: bendaharaShort,
        description: 'RKAS, Buku Kas Umum (BKU), Pajak & SPJ Dana BOS/BOPD',
        icon: FileText,
        targetPath: '/dashboard?tab=bendahara',
        color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400',
        roleEcosystem: 'portal',
        category: 'kontrol',
      });
    }

    // 15. Pos Satpam & Gerbang
    if (hasGerbangDuty || isGerbang || isPureGerbangStaff || isAdminRole || can('attendance.gate.scan')) {
      list.push({
        id: 'dash-satpam',
        code: 'SATPAM',
        tabKey: 'satpam',
        label: 'Pos Satpam & Gerbang',
        shortLabel: 'Satpam',
        description: 'Presensi Tap Kartu / QR Gate Scanner',
        icon: ShieldCheck,
        targetPath: '/dashboard?tab=satpam',
        color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400',
        roleEcosystem: 'satpam',
        category: 'kesiswaan',
      });
    }

    // 16. Piket Guru
    if (isPiketGuru && !isKepsek) {
      list.push({
        id: 'dash-piket',
        code: 'PIKET',
        tabKey: 'kelola',
        label: 'Piket Guru',
        shortLabel: 'Piket',
        description: 'Izin Siswa, Dispen & Presensi Harian Guru',
        icon: ScanLine,
        targetPath: '/dashboard?tab=kelola',
        color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
        roleEcosystem: 'piket',
        category: 'kesiswaan',
      });
    }

    // 17. Penguji Sidang PKL
    if (isPengujiSidang && !isKepsek) {
      list.push({
        id: 'dash-penguji-sidang',
        code: 'SIDANG',
        tabKey: 'sidang_guru',
        label: 'Meja Penguji Sidang PKL',
        shortLabel: 'Sidang',
        description: 'Penilaian Ujian Laporan Praktik Kerja Lapangan',
        icon: Award,
        targetPath: '/dashboard?tab=ringkasan&subtab=sidang_guru',
        color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
        roleEcosystem: 'pembimbing_pkl',
        category: 'akademik',
      });
    }

    return list;
  }, [
    isAdminRole,
    isKepsek,
    isKaprog,
    kaprogJurusan,
    isWaliKelas,
    waliKelasNama,
    isTuStaff,
    isTU,
    tuTabMeta,
    isKurikulum,
    can,
    isKesiswaan,
    isHubin,
    isPembimbingPkl,
    isBpbk,
    isBkk,
    isSarpras,
    isKabeng,
    isToolman,
    isPembinaEskul,
    isPelatihEskul,
    isKetarunaan,
    isPembinaDhuha,
    isKoperasi,
    hasGerbangDuty,
    isGerbang,
    isPureGerbangStaff,
    isPiketGuru,
    isPengujiSidang,
  ]);

  // Current active dashboard matcher helper
  const currentTab = searchParams.get('tab') || new URLSearchParams(location.search).get('tab');
  const activeDashboard = useMemo(() => {
    if (!currentTab) return undefined;
    return roleDashboards.find(d => d.tabKey === currentTab || d.targetPath.includes(`tab=${currentTab}`));
  }, [roleDashboards, currentTab]);

  const hasDashboard = (roleEcoOrCode: string): boolean => {
    const clean = roleEcoOrCode.toLowerCase().replace(/^dash-/, '');
    return roleDashboards.some(d => 
      d.roleEcosystem?.toLowerCase() === clean || 
      d.code.toLowerCase() === clean || 
      d.id.toLowerCase() === clean ||
      d.id.toLowerCase() === `dash-${clean}` ||
      d.tabKey.toLowerCase() === clean
    );
  };

  return {
    // Array kanonikal lengkap dengan metadata
    userDashboards: roleDashboards,
    // Alias yang langsung kompatibel dengan BottomNav (MobileBottomSubItem[])
    teacherDashboards: roleDashboards as MobileBottomSubItem[],
    activeDashboard,
    hasDashboard,
    roleCount: roleDashboards.length,
    isPendidik,
    isTuStaff,
    isPureGerbangStaff,
    hasGerbangDuty,
    isWaliKelas,
    isPembimbingPkl,
    isKepsek,
    isAdminRole,
    isAdmin: isAdminRole,
    waliKelasNama,
    kaprogJurusan,
    tuTabMeta,
  };
}
