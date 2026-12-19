import { 
  GraduationCap, Clock, BookOpen, Shield, HeartHandshake, 
  Mail, MessageSquare, ShoppingCart, Building2, Globe, Settings, FileText,
  Laptop,
  Award,
  Briefcase,
  LucideIcon
} from 'lucide-react';

export interface AbsentaApp {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  iconName: string;
  color: {
    bg: string;
    text: string;
    badge: string;
    hover: string;
    gradient: string;
  };
  defaultPath: string;
  pathPrefixes: string[];
  category: string;
}

export const ABSENTA_APPS_REGISTRY: AbsentaApp[] = [
  // 1. Akademik
  {
    id: 'academic',
    name: 'Akademik',
    description: 'Data induk siswa, guru, rombel, dan struktur sekolah',
    icon: GraduationCap,
    iconName: 'GraduationCap',
    color: {
      bg: 'bg-blue-500/10 dark:bg-blue-500/20',
      text: 'text-blue-600 dark:text-blue-400',
      badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200',
      hover: 'hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/50 dark:hover:bg-blue-950/20',
      gradient: 'from-blue-600 to-indigo-600',
    },
    defaultPath: '/academic/siswa',
    pathPrefixes: ['/academic', '/master', '/data-master', '/siswa', '/guru', '/kelas', '/documents', '/tahun-pelajaran', '/semester', '/jurusan', '/mapel'],
    category: 'DATA MASTER',
  },

  // 2. Presensi
  {
    id: 'attendance',
    name: 'Presensi',
    description: 'Pencatatan kehadiran kelas, guru, gerbang, dan rekapitulasi',
    icon: Clock,
    iconName: 'Clock',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      text: 'text-emerald-600 dark:text-emerald-400',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
      hover: 'hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20',
      gradient: 'from-emerald-600 to-teal-600',
    },
    defaultPath: '/attendance/dashboard',
    pathPrefixes: ['/attendance', '/absensi', '/presensi'],
    category: 'ABSENSI',
  },

  // 3. Kurikulum
  {
    id: 'kurikulum',
    name: 'Kurikulum',
    description: 'Jadwal pelajaran, jam KBM, modul ajar, dan rekap JP',
    icon: BookOpen,
    iconName: 'BookOpen',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      text: 'text-indigo-600 dark:text-indigo-400',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200',
      hover: 'hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/20',
      gradient: 'from-indigo-600 to-violet-600',
    },
    defaultPath: '/kurikulum/jadwal',
    pathPrefixes: ['/kurikulum', '/jadwal', '/jam-kbm', '/supervisi', '/kosp'],
    category: 'KURIKULUM',
  },

  // 4. CBT & Asesmen Ujian
  {
    id: 'cbt',
    name: 'CBT Ujian',
    description: 'Bank soal, jadwal ujian online, proctoring live monitoring, dan berita acara',
    icon: Laptop,
    iconName: 'Laptop',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      text: 'text-violet-600 dark:text-violet-400',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200',
      hover: 'hover:border-violet-300 dark:hover:border-violet-700 hover:bg-violet-50/50 dark:hover:bg-violet-950/20',
      gradient: 'from-violet-600 to-purple-600',
    },
    defaultPath: '/dashboard?tab=kurikulum&subtab=cbt',
    pathPrefixes: ['/cbt'],
    category: 'CBT',
  },

  // 5. Rapor
  {
    id: 'rapor',
    name: 'Rapor',
    description: 'E-Rapor Kurikulum Merdeka, penilaian siswa, leger kelas, dan cetak rapor',
    icon: FileText,
    iconName: 'FileText',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      text: 'text-sky-600 dark:text-sky-400',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
      hover: 'hover:border-sky-300 dark:hover:border-sky-700 hover:bg-sky-50/50 dark:hover:bg-sky-950/20',
      gradient: 'from-sky-600 to-indigo-600',
    },
    defaultPath: '/rapor/cetak',
    pathPrefixes: ['/rapor'],
    category: 'RAPOR',
  },

  // 4. Kesiswaan
  {
    id: 'kesiswaan',
    name: 'Kesiswaan',
    description: 'Buku pelanggaran, piket, izin keluar, dan prestasi',
    icon: Shield,
    iconName: 'Shield',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      text: 'text-amber-600 dark:text-amber-400',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
      hover: 'hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50/50 dark:hover:bg-amber-950/20',
      gradient: 'from-amber-500 to-orange-600',
    },
    defaultPath: '/kesiswaan/monitoring',
    pathPrefixes: ['/kesiswaan', '/affairs', '/pelanggaran', '/prestasi', '/piket'],
    category: 'KESISWAAN',
  },

  // 5. Konseling
  {
    id: 'bpbk',
    name: 'Konseling',
    description: 'Layanan BP/BK, rekam kasus siswa, dan pemanggilan orang tua',
    icon: HeartHandshake,
    iconName: 'HeartHandshake',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      text: 'text-rose-600 dark:text-rose-400',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200',
      hover: 'hover:border-rose-300 dark:hover:border-rose-700 hover:bg-rose-50/50 dark:hover:bg-rose-950/20',
      gradient: 'from-rose-600 to-pink-600',
    },
    defaultPath: '/bpbk/dashboard',
    pathPrefixes: ['/bpbk', '/bk', '/konseling', '/bimbingan'],
    category: 'BP/BK',
  },

  // 6. Persuratan
  {
    id: 'correspondence',
    name: 'Persuratan',
    description: 'Administrasi surat dinas masuk, surat keluar, dan disposisi',
    icon: Mail,
    iconName: 'Mail',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      text: 'text-cyan-600 dark:text-cyan-400',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/50 dark:text-cyan-200',
      hover: 'hover:border-cyan-300 dark:hover:border-cyan-700 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/20',
      gradient: 'from-cyan-600 to-blue-600',
    },
    defaultPath: '/correspondence/dashboard',
    pathPrefixes: ['/correspondence', '/surat', '/persuratan'],
    category: 'PERSURATAN',
  },

  // 6b. Kotak Saran Digital
  {
    id: 'kotak-saran',
    name: 'Kotak Saran',
    description: 'Saluran aspirasi dinamis warga sekolah, pelacak tiket, dan dasbor tindak lanjut PKKS',
    icon: MessageSquare,
    iconName: 'MessageSquare',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      text: 'text-indigo-600 dark:text-indigo-400',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200',
      hover: 'hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/20',
      gradient: 'from-indigo-600 to-purple-600',
    },
    defaultPath: '/kotak-saran',
    pathPrefixes: ['/kotak-saran'],
    category: 'LAYANAN',
  },

  // 6c. Portofolio & Siklus PKKS Kemendikdasmen
  {
    id: 'pkks',
    name: 'Portofolio PKKS',
    description: 'Siklus Pengelolaan Kinerja Kepala Sekolah (D3 Ruang GTK), bukti dukung SSOT & visitasi pengawas',
    icon: Award,
    iconName: 'Award',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      text: 'text-emerald-600 dark:text-emerald-400',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
      hover: 'hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20',
      gradient: 'from-emerald-600 to-teal-600',
    },
    defaultPath: '/pkks',
    pathPrefixes: ['/pkks'],
    category: 'MANAJEMEN',
  },

  // 6d. Perencanaan Sekolah (RKJM, RKT & RKAS — SSOT Pilar 2 PKKS)
  {
    id: 'perencanaan-sekolah',
    name: 'RKJM / RKT / RKAS',
    description: 'Perencanaan strategis 4 tahunan, rencana kerja tahunan, dan anggaran sekolah berbasis 8 SNP & Rapor Pendidikan',
    icon: FileText,
    iconName: 'FileSpreadsheet',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      text: 'text-sky-600 dark:text-sky-400',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
      hover: 'hover:border-sky-300 dark:hover:border-sky-700 hover:bg-sky-50/50 dark:hover:bg-sky-950/20',
      gradient: 'from-sky-600 to-indigo-600',
    },
    defaultPath: '/perencanaan-sekolah',
    pathPrefixes: ['/perencanaan-sekolah'],
    category: 'MANAJEMEN',
  },

  // 7. WhatsApp
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    description: 'Gateway notifikasi, chatbot otomatis, dan manajemen grup',
    icon: MessageSquare,
    iconName: 'MessageSquare',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      text: 'text-emerald-600 dark:text-emerald-400',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
      hover: 'hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20',
      gradient: 'from-emerald-600 to-green-600',
    },
    defaultPath: '/settings/whatsapp',
    pathPrefixes: ['/chatlog', '/whatsapp-health'],
    category: 'WHATSAPP',
  },

  // 8. Koperasi
  {
    id: 'cooperative',
    name: 'Koperasi',
    description: 'Kasir POS toko/kantin, simpan pinjam, voucher, dan laporan SHU',
    icon: ShoppingCart,
    iconName: 'ShoppingCart',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      text: 'text-orange-600 dark:text-orange-400',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200',
      hover: 'hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50/50 dark:hover:bg-orange-950/20',
      gradient: 'from-orange-500 to-amber-600',
    },
    defaultPath: '/cooperative/dashboard',
    pathPrefixes: ['/cooperative', '/koperasi', '/pos', '/savings', '/loans'],
    category: 'KOPERASI',
  },

  // 9. Sarpras
  {
    id: 'sarpras',
    name: 'Sarpras',
    description: 'Inventaris aset, peminjaman ruangan, dan pemeliharaan sarana',
    icon: Building2,
    iconName: 'Building2',
    color: {
      bg: 'bg-purple-500/10 dark:bg-purple-500/20',
      text: 'text-purple-600 dark:text-purple-400',
      badge: 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200',
      hover: 'hover:border-purple-300 dark:hover:border-purple-700 hover:bg-purple-50/50 dark:hover:bg-purple-950/20',
      gradient: 'from-purple-600 to-indigo-600',
    },
    defaultPath: '/sarpras/dashboard',
    pathPrefixes: ['/sarpras', '/fasilitas', '/inventory', '/ruangan'],
    category: 'SARPRAS',
  },

  // 10. Hubin
  {
    id: 'hubin',
    name: 'Hubin & PKL',
    description: 'Kemitraan industri DU-DI, MoU, penempatan & asesmen PKL',
    icon: Globe,
    iconName: 'Globe',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      text: 'text-teal-600 dark:text-teal-400',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200',
      hover: 'hover:border-teal-300 dark:hover:border-teal-700 hover:bg-teal-50/50 dark:hover:bg-teal-950/20',
      gradient: 'from-teal-600 to-emerald-600',
    },
    defaultPath: '/hubin',
    pathPrefixes: ['/hubin', '/pkl', '/magang'],
    category: 'HUBIN',
  },

  // 11. BKK (Bursa Kerja Khusus)
  {
    id: 'bkk',
    name: 'Bursa Kerja Khusus (BKK)',
    description: 'Penyaluran alumni, lowongan kerja, pelamar & tracer study',
    icon: Award,
    iconName: 'Award',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      text: 'text-sky-600 dark:text-sky-400',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
      hover: 'hover:border-sky-300 dark:hover:border-sky-700 hover:bg-sky-50/50 dark:hover:bg-sky-950/20',
      gradient: 'from-sky-600 to-indigo-600',
    },
    defaultPath: '/dashboard?tab=bkk',
    pathPrefixes: ['/bkk', '/tracer'],
    category: 'BKK',
  },

  // 11. Setelan
  {
    id: 'settings',
    name: 'Setelan',
    description: 'Konfigurasi sekolah, manajemen pengguna, role, dan backup',
    icon: Settings,
    iconName: 'Settings',
    color: {
      bg: 'bg-slate-500/10 dark:bg-slate-500/20',
      text: 'text-slate-600 dark:text-slate-400',
      badge: 'bg-slate-100 text-slate-800 dark:bg-slate-900/50 dark:text-slate-200',
      hover: 'hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/50 dark:hover:bg-slate-950/20',
      gradient: 'from-slate-600 to-zinc-700',
    },
    defaultPath: '/settings',
    pathPrefixes: ['/settings', '/pengaturan', '/users', '/user-management', '/service-center', '/services', '/catalog', '/support', '/management', '/superadmin'],
    category: 'SISTEM',
  },
];

/**
 * Mendapatkan aplikasi yang sedang aktif berdasarkan path URL saat ini
 */
export function getActiveApp(pathname: string): AbsentaApp | null {
  const p = pathname.toLowerCase();
  if (p === '/' || p === '/dashboard' || p === '/apps') {
    return null;
  }
  return ABSENTA_APPS_REGISTRY.find(app => 
    app.pathPrefixes.some(prefix => p.startsWith(prefix.toLowerCase()))
  ) || null;
}

/**
 * Menyaring aplikasi yang boleh diakses pengguna berdasarkan Capabilities & Position Codes (Dual-Tier)
 */
export function getVisibleApps(
  userCapabilities: string[] = [],
  _activeFeatures: string[] = [],
  roleName?: string,
  positionCodes: string[] = []
): AbsentaApp[] {
  const normalizedRole = (roleName || '').toUpperCase().trim();
  const caps = new Set(userCapabilities.map(c => String(c).trim()));
  const pos = new Set(positionCodes.map(p => String(p).toUpperCase().trim()));

  const hasCap = (...prefixes: string[]) => {
    for (const prefix of prefixes) {
      for (const c of caps) {
        if (c.startsWith(prefix) || c === prefix) return true;
      }
    }
    return false;
  };

  const hasPos = (...codes: string[]) => codes.some(code => pos.has(code));

  // 1. Admin & Superadmin memiliki akses ke seluruh aplikasi sekolah
  const isAdmin = normalizedRole === 'ADMIN' || normalizedRole === 'SUPERADMIN' || hasCap('core.system.config');
  if (isAdmin) {
    return ABSENTA_APPS_REGISTRY;
  }

  // 2. Anggota Koperasi Eksternal: Murni hanya boleh akses modul Koperasi
  if (normalizedRole === 'ANGGOTA_KOPERASI_EXTERNAL') {
    return ABSENTA_APPS_REGISTRY.filter(app => app.id === 'cooperative');
  }

  // 3. Evaluasi granular berdasarkan kapabilitas fungsional (PoLP) & penugasan struktural
  return ABSENTA_APPS_REGISTRY.filter(app => {
    switch (app.id) {
      // Data Akademik
      case 'academic':
        return normalizedRole === 'GURU' || normalizedRole === 'SISWA' ||
          hasCap('academic.') ||
          hasPos('KEPALA_SEKOLAH', 'TU_KEPALA', 'TU_KEPEGAWAIAN', 'TU_KESISWAAN', 'KURIKULUM', 'WALIKELAS');

      // Presensi Kehadiran
      case 'attendance':
        return normalizedRole === 'GURU' || normalizedRole === 'SISWA' ||
          hasCap('attendance.') ||
          hasPos('GERBANG', 'PETUGAS_KELAS', 'KEPALA_SEKOLAH', 'KESISWAAN', 'WALIKELAS');

      // Kurikulum & Pembelajaran
      case 'kurikulum':
        return hasPos('KURIKULUM', 'KEPALA_SEKOLAH') ||
          hasCap('curriculum.') ||
          hasCap('academic.teaching.') ||
          (normalizedRole === 'GURU' && hasCap('academic.schedules.')) ||
          (normalizedRole === 'SISWA' && hasCap('academic.schedules.view.list'));

      // CBT & Ujian Berbasis Komputer
      case 'cbt':
        return hasPos('KURIKULUM', 'KEPALA_SEKOLAH', 'WALIKELAS') ||
          hasCap('cbt.') ||
          normalizedRole === 'GURU' || normalizedRole === 'SISWA';

      // E-Rapor
      case 'rapor':
        return hasPos('KURIKULUM', 'WALIKELAS', 'KEPALA_SEKOLAH') ||
          hasCap('academic.activities.grades.') ||
          hasCap('academic.pleno.') ||
          hasCap('rapor.') ||
          normalizedRole === 'GURU' || normalizedRole === 'SISWA';

      // Kesiswaan & Kedisiplinan
      case 'kesiswaan':
        return hasPos('KESISWAAN', 'PEMBINA_ESKUL', 'KETUA_PEMBINA_TARUNA', 'BPBK', 'GERBANG', 'WALIKELAS', 'KEPALA_SEKOLAH') ||
          hasCap('affairs.') ||
          normalizedRole === 'GURU' || normalizedRole === 'SISWA';

      // Konseling BP/BK
      case 'bpbk':
        return hasPos('BPBK', 'KEPALA_SEKOLAH', 'WALIKELAS') ||
          hasCap('bk.') ||
          normalizedRole === 'GURU' || normalizedRole === 'SISWA';

      // Persuratan & Arsip Digital
      case 'correspondence':
        return hasPos('TU_PERSURATAN', 'TU_KEPALA', 'KEPALA_SEKOLAH') ||
          hasCap('correspondence.inbox.manage', 'correspondence.outbox.manage', 'correspondence.outbox.sign');

      case 'kotak-saran':
        return true;

      case 'pkks':
        return hasPos('KEPALA_SEKOLAH', 'KURIKULUM', 'WAKA_KURIKULUM', 'KESISWAAN', 'WAKA_KESISWAAN', 'SARPRAS', 'WAKA_SARPRAS', 'TU_KEPALA', 'KEPALA_TU', 'HUMAS', 'HUBIN');

      // WhatsApp Gateway
      case 'whatsapp':
        return hasCap('whatsapp.manage.config', 'notify.send.test.whatsapp');

      // Koperasi Sekolah
      case 'cooperative':
        return hasPos('KETUA_KOPERASI', 'BENDAHARA_KOPERASI', 'SEKRETARIS_KOPERASI', 'MANAJER_TOKO_KOPERASI', 'PENGAWAS_KOPERASI') ||
          hasCap('cooperative.') ||
          normalizedRole === 'GURU' || normalizedRole === 'SISWA';

      // Sarana & Prasarana
      case 'sarpras':
        return hasPos('SARPRAS', 'TU_SARPRAS', 'TOOLMAN', 'KABENG', 'KEPALA_SEKOLAH') ||
          hasCap('sarpras.inventory.manage', 'sarpras.loans.manage', 'sarpras.repairs.manage');

      // Hubungan Industri (Hubin & PKL)
      case 'hubin':
        return hasPos('HUBIN', 'KAPROG', 'KEPALA_SEKOLAH') ||
          hasCap('hubin.guidance.manage', 'hubin.pkl.manage', 'hubin.self.pkl', 'hubin.self.logbook');

      // Bursa Kerja Khusus (BKK)
      case 'bkk':
        return hasPos('BKK', 'SUB_BKK_PENYALURAN', 'HUBIN', 'KEPALA_SEKOLAH') ||
          hasCap('bkk.manage', 'hubin.bkk.manage', 'hubin.tracer.manage');

      // Setelan Sistem
      case 'settings':
        return hasCap('core.system.config.view', 'core.users.roles.update', 'core.users.create');

      default:
        return true;
    }
  });
}
