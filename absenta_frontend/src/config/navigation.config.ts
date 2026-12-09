import { 
  GraduationCap, 
  Clock, 
  Wallet, 
  Briefcase, 
  Building2, 
  HeartHandshake,
  BookOpen,
  Users,
  FileText,
  Laptop,
  Mail,
  ShieldCheck,
  UserCheck,
  Award
} from 'lucide-react';
import type { HubType } from '../store/navStore';

export interface HubConfig {
  id: HubType;
  label: string;
  icon: any;
  color: string;
  bg: string;
  solidBg: string; // Used for Desktop/Solid active states
  desc: string;
  keywords: string[]; // Keywords to match with API group names
}

export const MASTER_HUBS: HubConfig[] = [
  { 
    id: 'AKADEMIK', 
    label: 'Master', 
    icon: GraduationCap, 
    color: 'text-blue-600', 
    bg: 'bg-blue-50',
    solidBg: 'bg-blue-600',
    desc: 'Data Referensi Sekolah',
    keywords: ['AKADEMIK', 'DATA MASTER', 'MASTER']
  },
  {
    id: 'KURIKULUM',
    label: 'Kurikulum',
    icon: BookOpen,
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    solidBg: 'bg-teal-600',
    desc: 'Jadwal & Pembelajaran',
    keywords: ['KURIKULUM', 'JADWAL', 'MAPEL', 'PELAJARAN']
  },
  {
    id: 'KESISWAAN',
    label: 'Kesiswaan',
    icon: Users,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    solidBg: 'bg-amber-600',
    desc: 'Ekskul & Kedisiplinan',
    keywords: ['KESISWAAN', 'EKSKUL', 'OSIS', 'SISWA']
  },
  { 
    id: 'SARPRAS', 
    label: 'Sarpras', 
    icon: Building2, 
    color: 'text-indigo-600', 
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Aset & Inventaris',
    keywords: ['SARPRAS', 'SARANA PRASARANA', 'INVENTORY', 'ASET']
  },
  { 
    id: 'HUBIN', 
    label: 'Hubin', 
    icon: Briefcase, 
    color: 'text-purple-600', 
    bg: 'bg-purple-50',
    solidBg: 'bg-purple-600',
    desc: 'PKL & Industri',
    keywords: ['HUBIN', 'PKL', 'MITRA', 'INDUSTRI']
  },
  {
    id: 'BPBK',
    label: 'BP/BK',
    icon: HeartHandshake,
    color: 'text-rose-600',
    bg: 'bg-rose-50',
    solidBg: 'bg-rose-600',
    desc: 'Bimbingan Konseling',
    keywords: ['BP/BK', 'BPBK', 'BK']
  },
  { 
    id: 'KOPERASI', 
    label: 'Koperasi', 
    icon: Wallet, 
    color: 'text-orange-600', 
    bg: 'bg-orange-50',
    solidBg: 'bg-orange-600',
    desc: 'Koperasi & Kantin',
    keywords: ['KOPERASI', 'KANTIN', 'COOPERATIVE']
  },
  { 
    id: 'ABSENSI', 
    label: 'Absensi', 
    icon: Clock, 
    color: 'text-emerald-600', 
    bg: 'bg-emerald-50',
    solidBg: 'bg-emerald-600',
    desc: 'Kehadiran Realtime',
    keywords: ['ABSENSI', 'ATTENDANCE']
  },
  { 
    id: 'RAPOR', 
    label: 'Rapor', 
    icon: FileText, 
    color: 'text-sky-600', 
    bg: 'bg-sky-50',
    solidBg: 'bg-sky-600',
    desc: 'E-Rapor & Nilai',
    keywords: ['RAPOR', 'RAPORT', 'ERAPOR', 'NILAI']
  },
  { 
    id: 'CBT', 
    label: 'CBT', 
    icon: Laptop, 
    color: 'text-violet-600', 
    bg: 'bg-violet-50',
    solidBg: 'bg-violet-600',
    desc: 'Ujian & Bank Soal',
    keywords: ['CBT', 'UJIAN', 'TEST', 'EXAM']
  },
  {
    id: 'PERSURATAN',
    label: 'Persuratan',
    icon: Mail,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    solidBg: 'bg-amber-600',
    desc: 'Surat Menyurat Sekolah',
    keywords: ['PERSURATAN', 'CORRESPONDENCE', 'SURAT']
  }
];

export const getHubByLabel = (label: string): HubType | undefined => {
  const cleanLabel = label.trim().toUpperCase();
  const hub = MASTER_HUBS.find(h => 
    h.id === cleanLabel || h.keywords.some(k => cleanLabel.includes(k))
  );
  return hub?.id;
};

export interface RoleWorkspaceConfig {
  id: string;
  label: string;
  badge: string;
  icon: any;
  color: string;
  bg: string;
  solidBg: string;
  desc: string;
  requiredCapability?: string;
  requiredPositionCode?: string;
  requiredRoleName?: string;
  defaultPath: string;
  targetGroupKeywords?: string[];
  crossModulePaths?: string[];
}

export const ROLE_WORKSPACES: RoleWorkspaceConfig[] = [
  {
    id: 'ADMIN_WORKSPACE',
    label: 'Administrasi',
    badge: 'Admin',
    icon: ShieldCheck,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Pusat Kendali Data Master & Operasional Sekolah',
    requiredRoleName: 'ADMIN',
    defaultPath: '/academic',
    targetGroupKeywords: ['AKADEMIK', 'DATA MASTER', 'MASTER', 'SISTEM'],
    crossModulePaths: [
      '/kurikulum/dashboard',
      '/cbt/bank-soal',
      '/cbt/jadwal',
      '/cbt/sesi',
      '/kesiswaan/monitoring',
      '/sarpras/dashboard',
      '/hubin/dashboard',
      '/bpbk/dashboard',
      '/rapor/input-nilai',
      '/attendance/rekap',
      '/management/platform-compliance',
      '/users',
      '/settings'
    ]
  },
  {
    id: 'STUDENT_WORKSPACE',
    label: 'Siswa',
    badge: 'Siswa',
    icon: GraduationCap,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Aktivitas Belajar & Presensi',
    requiredRoleName: 'SISWA',
    defaultPath: '/dashboard',
    crossModulePaths: [
      '/attendance/my-attendance',
      '/cbt/ruang-ujian',
      '/kurikulum/jadwal',
      '/bpbk/konseling',
      '/rapor/nilai',
      '/profile',
      '/cooperative/store',
      '/cooperative/savings',
      '/cooperative/rat',
      '/sarpras/loans',
      '/hubin/absensi'
    ]
  },
  {
    id: 'TEACHER_WORKSPACE',
    label: 'Guru',
    badge: 'Mengajar',
    icon: BookOpen,
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    solidBg: 'bg-teal-600',
    desc: 'Aktivitas Harian & KBM',
    requiredRoleName: 'GURU',
    defaultPath: '/attendance/riwayat-ajar',
    crossModulePaths: [
      '/cbt/bank-soal',
      '/cbt/jadwal',
      '/cbt/sesi',
      '/kesiswaan/pelanggaran',
      '/cooperative/savings',
      '/cooperative/rat',
      '/sarpras/loans',
      '/bpbk/rujukan',
      '/kesiswaan/jadwal-kegiatan',
      '/bpbk/asesmen'
    ]
  },
  {
    id: 'WALIKELAS_WORKSPACE',
    label: 'Wali Kelas',
    badge: 'Wali Kelas',
    icon: GraduationCap,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    solidBg: 'bg-blue-600',
    desc: 'Monitoring & Rekap Kelas',
    requiredCapability: 'dashboard.view.walikelas',
    requiredPositionCode: 'WALIKELAS',
    defaultPath: '/dashboard?tab=binaan',
    crossModulePaths: [
      '/dashboard',
      '/cbt/sesi',
      '/bpbk/cases',
      '/kesiswaan/pelanggaran',
      '/rapor/input-nilai',
      '/rapor/cetak',
      '/rapor/nilai',
      '/rapor/p5'
    ]
  },
  {
    id: 'KAPROG_WORKSPACE',
    label: 'Kaprog / Jurusan',
    badge: 'Kaprog',
    icon: Award,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Monitoring & Tata Kelola Jurusan',
    requiredPositionCode: 'KAPROG',
    defaultPath: '/dashboard?tab=kaprog',
    crossModulePaths: [
      '/dashboard',
      '/academic/siswa',
      '/academic/registrasi-siswa',
      '/kurikulum/jadwal',
      '/hubin/pkl'
    ]
  },
  {
    id: 'KURIKULUM_WORKSPACE',
    label: 'Kurikulum',
    badge: 'Kurikulum',
    icon: ShieldCheck,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    solidBg: 'bg-sky-600',
    desc: 'Struktur, Jadwal & KBM',
    requiredCapability: 'academic.manage.academic',
    requiredPositionCode: 'KURIKULUM',
    defaultPath: '/kurikulum/dashboard',
    targetGroupKeywords: ['KURIKULUM'],
    crossModulePaths: [
      '/cbt/bank-soal',
      '/cbt/jadwal',
      '/cbt/sesi',
      '/attendance/monitoring',
      '/attendance/guru-monitoring',
      '/attendance/rekap',
      '/attendance/tracking-siswa',
      '/hubin/monitoring',
      '/kesiswaan/pelanggaran',
      '/kesiswaan/jenis-pelanggaran',
      '/sarpras/loans',
      '/bpbk/cases',
      '/bpbk/asesmen',
      '/kesiswaan/jadwal-kegiatan',
      '/kesiswaan/pembina-upacara',
      '/kurikulum/jadwal-piket'
    ]
  },
  {
    id: 'KESISWAAN_WORKSPACE',
    label: 'Kesiswaan',
    badge: 'Kesiswaan',
    icon: Users,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    solidBg: 'bg-amber-600',
    desc: 'Kedisiplinan & Prestasi',
    requiredCapability: 'dashboard.view.kesiswaan',
    requiredPositionCode: 'KESISWAAN',
    defaultPath: '/kesiswaan/monitoring',
    targetGroupKeywords: ['KESISWAAN'],
    crossModulePaths: [
      '/kurikulum/jadwal',
      '/bpbk/cases',
      '/kesiswaan/pembina-upacara'
    ]
  },
  {
    id: 'SARPRAS_WORKSPACE',
    label: 'Sarpras',
    badge: 'Sarpras',
    icon: Building2,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Aset & Inventaris Sekolah',
    requiredCapability: 'dashboard.view.sarpras',
    requiredPositionCode: 'SARPRAS',
    defaultPath: '/sarpras/dashboard',
    targetGroupKeywords: ['SARPRAS'],
    crossModulePaths: [
      '/academic/kelas'
    ]
  },
  {
    id: 'HUBIN_WORKSPACE',
    label: 'Hubin',
    badge: 'Hubin',
    icon: Briefcase,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    solidBg: 'bg-purple-600',
    desc: 'PKL & Kemitraan DU-DI',
    requiredCapability: 'dashboard.view.hubin',
    requiredPositionCode: 'HUBIN',
    defaultPath: '/hubin',
    targetGroupKeywords: ['HUBIN'],
    crossModulePaths: [
      '/kurikulum/jadwal',
      '/academic/siswa'
    ]
  },
  {
    id: 'BKK_WORKSPACE',
    label: 'BKK',
    badge: 'Bursa Kerja',
    icon: Award,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    solidBg: 'bg-sky-600',
    desc: 'Bursa Kerja Khusus & Penyaluran Alumni',
    requiredPositionCode: 'BKK',
    defaultPath: '/dashboard?tab=bkk',
    targetGroupKeywords: ['BKK'],
    crossModulePaths: [
      '/hubin',
      '/academic/siswa'
    ]
  },
  {
    id: 'BPBK_WORKSPACE',
    label: 'BP/BK',
    badge: 'BP/BK',
    icon: HeartHandshake,
    color: 'text-rose-600',
    bg: 'bg-rose-50',
    solidBg: 'bg-rose-600',
    desc: 'Konseling & Bimbingan',
    requiredCapability: 'bk.counseling.manage',
    requiredPositionCode: 'BPBK',
    defaultPath: '/bpbk/dashboard',
    targetGroupKeywords: ['BP/BK', 'BPBK', 'BK'],
    crossModulePaths: [
      '/kesiswaan/pelanggaran',
      '/academic/siswa'
    ]
  },
  {
    id: 'KEPSEK_WORKSPACE',
    label: 'Kepsek',
    badge: 'Eksekutif',
    icon: Briefcase,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    solidBg: 'bg-purple-600',
    desc: 'Monitoring & Mutu Sekolah',
    requiredCapability: 'dashboard.view.kepsek',
    requiredPositionCode: 'KEPALA_SEKOLAH',
    defaultPath: '/kurikulum/dashboard',
    crossModulePaths: [
      '/cbt/sesi',
      '/hubin/monitoring',
      '/bpbk/cases',
      '/sarpras/inventory'
    ]
  },
  {
    id: 'COOPERATIVE_WORKSPACE',
    label: 'Koperasi',
    badge: 'Koperasi',
    icon: Wallet,
    color: 'text-orange-600',
    bg: 'bg-orange-50',
    solidBg: 'bg-orange-600',
    desc: 'Koperasi & Kantin Sekolah',
    requiredCapability: 'cooperative.dashboard.view.overview',
    defaultPath: '/cooperative/dashboard',
    targetGroupKeywords: ['KOPERASI', 'KANTIN', 'COOPERATIVE']
  },
  {
    id: 'CBT_WORKSPACE',
    label: 'CBT Ujian',
    badge: 'CBT',
    icon: Laptop,
    color: 'text-violet-600',
    bg: 'bg-violet-50',
    solidBg: 'bg-violet-600',
    desc: 'Ujian Berbasis Komputer & Bank Soal',
    defaultPath: '/dashboard?tab=kurikulum&subtab=cbt',
    targetGroupKeywords: ['CBT', 'UJIAN']
  },
  {
    id: 'RAPOR_WORKSPACE',
    label: 'Rapor',
    badge: 'E-Rapor',
    icon: FileText,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    solidBg: 'bg-sky-600',
    desc: 'E-Rapor & Input Nilai',
    defaultPath: '/rapor/input-nilai',
    targetGroupKeywords: ['RAPOR', 'NILAI']
  },
  // ─── TATA USAHA GRANULAR WORKSPACES ────────────────────────────────
  {
    id: 'TU_KOORDINATOR_WORKSPACE',
    label: 'Koordinator TU',
    badge: 'TU',
    icon: ShieldCheck,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Supervisi Administrasi TU',
    requiredPositionCode: 'TU_KEPALA',
    defaultPath: '/correspondence/dashboard',
    targetGroupKeywords: ['PERSURATAN'],
    crossModulePaths: [
      '/academic/siswa',
      '/academic/registrasi-siswa',
      '/academic/guru',
      '/billing/invoices',
      '/sarpras/inventory',
      '/academic/ppdb-mapping',
      '/academic/struktur-organisasi',
      '/academic/buku-induk',
      '/correspondence/surat-keterangan',
      '/correspondence/mutasi',
      '/correspondence/bast-ijazah',
      '/correspondence/dkn'
    ]
  },
  {
    id: 'TU_PERSURATAN_WORKSPACE',
    label: 'TU Persuratan',
    badge: 'TU',
    icon: Mail,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    solidBg: 'bg-amber-600',
    desc: 'Arsip & Surat Menyurat',
    requiredPositionCode: 'TU_PERSURATAN',
    defaultPath: '/correspondence/dashboard',
    targetGroupKeywords: ['PERSURATAN'],
    crossModulePaths: [
      '/correspondence/surat-keterangan',
      '/correspondence/mutasi',
      '/correspondence/bast-ijazah',
      '/correspondence/dkn'
    ]
  },
  {
    id: 'TU_KEUANGAN_WORKSPACE',
    label: 'TU Keuangan',
    badge: 'TU',
    icon: Wallet,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
    solidBg: 'bg-emerald-600',
    desc: 'Kelola SPP & Billing',
    requiredPositionCode: 'TU_KEUANGAN',
    defaultPath: '/billing/invoices',
    crossModulePaths: [
      '/billing/invoices',
      '/cooperative/dashboard'
    ]
  },
  {
    id: 'TU_KEPEGAWAIAN_WORKSPACE',
    label: 'TU Kepegawaian & Dapodik',
    badge: 'TU',
    icon: Users,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    solidBg: 'bg-blue-600',
    desc: 'Data Induk & Dapodik',
    requiredPositionCode: 'TU_KEPEGAWAIAN',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard',
      '/academic',
      '/kurikulum/dashboard',
      '/academic/siswa',
      '/academic/registrasi-siswa',
      '/academic/guru',
      '/documents/member-docs',
      '/academic/ppdb-mapping',
      '/academic/struktur-organisasi',
      '/academic/transition',
      '/academic/pleno',
      '/academic/siswa-cards',
      '/academic/staff-logs',
      '/users',
      '/settings',
      '/academic/tahun-pelajaran',
      '/academic/semester',
      '/academic/jurusan',
      '/academic/kelas',
      '/academic/mapel',
      '/kurikulum/struktur',
      '/kurikulum/guru-mapel',
      '/kurikulum/wali-kelas',
      '/kurikulum/kalender',
      '/kurikulum/jam-kbm',
      '/kurikulum/jadwal',
      '/kurikulum/jadwal-piket',
      '/kurikulum/rekap-kbm',
      '/academic/buku-induk',
      '/correspondence/surat-keterangan',
      '/correspondence/mutasi',
      '/correspondence/bast-ijazah',
      '/correspondence/dkn'
    ]
  },
  {
    id: 'TU_SARPRAS_WORKSPACE',
    label: 'TU Sarpras',
    badge: 'TU',
    icon: Building2,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    solidBg: 'bg-purple-600',
    desc: 'Kelola Aset & Inventaris',
    requiredPositionCode: 'TU_SARPRAS',
    defaultPath: '/sarpras/inventory',
    crossModulePaths: [
      '/sarpras/inventory',
      '/sarpras/loans',
      '/sarpras/maintenance'
    ]
  },
  {
    id: 'TU_KESISWAAN_WORKSPACE',
    label: 'TU Kesiswaan',
    badge: 'TU',
    icon: GraduationCap,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    solidBg: 'bg-sky-600',
    desc: 'Buku Induk, Mutasi & Kartu Pelajar',
    requiredPositionCode: 'TU_KESISWAAN',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard',
      '/academic/siswa',
      '/academic/registrasi-siswa',
      '/academic/buku-induk',
      '/academic/transition',
      '/academic/siswa-cards',
      '/documents/member-docs',
      '/correspondence/mutasi',
      '/correspondence/bast-ijazah'
    ]
  },
  {
    id: 'TU_PERPUSTAKAAN_WORKSPACE',
    label: 'TU Perpustakaan',
    badge: 'TU',
    icon: BookOpen,
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    solidBg: 'bg-teal-600',
    desc: 'Layanan Pustaka & Bebas Pustaka',
    requiredPositionCode: 'TU_PERPUSTAKAAN',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard',
      '/correspondence/bast-ijazah',
      '/academic/siswa',
      '/documents/member-docs'
    ]
  },
  {
    id: 'TU_KURIKULUM_WORKSPACE',
    label: 'TU Adm. Kurikulum',
    badge: 'TU',
    icon: FileText,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    solidBg: 'bg-indigo-600',
    desc: 'Jadwal, DKN, Leger & Ujian',
    requiredPositionCode: 'TU_KURIKULUM',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard',
      '/correspondence/dkn',
      '/kurikulum/jadwal',
      '/academic/mapel'
    ]
  },
  {
    id: 'TU_HUMAS_WORKSPACE',
    label: 'TU Humas & Front Office',
    badge: 'TU',
    icon: Users,
    color: 'text-cyan-600',
    bg: 'bg-cyan-50',
    solidBg: 'bg-cyan-600',
    desc: 'Resepsionis, Buku Tamu & Informasi',
    requiredPositionCode: 'TU_HUMAS',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard',
      '/documents/member-docs'
    ]
  },
  {
    id: 'TU_IT_WORKSPACE',
    label: 'Teknisi IT & CBT',
    badge: 'TU',
    icon: Laptop,
    color: 'text-slate-700',
    bg: 'bg-slate-100',
    solidBg: 'bg-slate-700',
    desc: 'Server, Jaringan & Operator CBT',
    requiredPositionCode: 'TU_IT',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard',
      '/cbt/jadwal',
      '/cbt/analisis'
    ]
  },
  {
    id: 'TU_LAYANAN_KHUSUS_WORKSPACE',
    label: 'Layanan Khusus TU',
    badge: 'TU',
    icon: Building2,
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    solidBg: 'bg-emerald-700',
    desc: 'Caraka, Kebersihan, Taman & Driver',
    requiredPositionCode: 'TU_LAYANAN_KHUSUS',
    defaultPath: '/dashboard?tab=kepegawaian',
    crossModulePaths: [
      '/dashboard'
    ]
  }
];

export const normalizePositionCode = (codeOrName: string): string => {
  if (!codeOrName) return '';
  const s = String(codeOrName).toUpperCase().trim();
  if (s.includes('TU_SARPRAS')) return 'TU_SARPRAS';
  if (s.includes('TU_KESISWAAN')) return 'TU_KESISWAAN';
  if (s.includes('TU_PERPUSTAKAAN') || s.includes('PUSTAKAWAN')) return 'TU_PERPUSTAKAAN';
  if (s.includes('TU_KURIKULUM')) return 'TU_KURIKULUM';
  if (s.includes('TU_HUMAS')) return 'TU_HUMAS';
  if (s.includes('TU_IT')) return 'TU_IT';
  if (s.includes('TU_LAYANAN_KHUSUS')) return 'TU_LAYANAN_KHUSUS';
  if (s.includes('TU_KEUANGAN')) return 'TU_KEUANGAN';
  if (s.includes('TU_PERSURATAN')) return 'TU_PERSURATAN';
  if (s.includes('TU_KEPEGAWAIAN')) return 'TU_KEPEGAWAIAN';
  if (s.includes('TU_KEPALA') || s === 'TU') return 'TU_KEPALA';
  if (s.includes('KURIKULUM')) return 'KURIKULUM';
  if (s.includes('WALIKELAS') || s.includes('WALI KELAS') || s.includes('WALI_KELAS')) return 'WALIKELAS';
  if (s.includes('KESISWAAN')) return 'KESISWAAN';
  if (s.includes('HUBIN') || s.includes('HUMAS')) return 'HUBIN';
  if (s.includes('SARPRAS')) return 'SARPRAS';
  if (s.includes('KEPALA_SEKOLAH') || s.includes('KEPALA SEKOLAH')) return 'KEPALA_SEKOLAH';
  if (s.includes('BPBK') || s.includes('BP/BK') || s === 'BK') return 'BPBK';
  if (s.includes('KAPROG')) return 'KAPROG';
  if (s.includes('KABENG')) return 'KABENG';
  if (s.includes('PIKET')) return 'PIKET';
  if (s.includes('GERBANG') || s.includes('SATPAM') || s.includes('GATE')) return 'GERBANG';
  if (s.includes('TOOLMAN')) return 'TOOLMAN';
  if (s.includes('BKK')) return 'BKK';
  if (s.includes('PEMBINA')) return 'PEMBINA_ESKUL';
  if (s.includes('KETUA_KOPERASI') || s.includes('KETUA KOPERASI')) return 'KETUA_KOPERASI';
  if (s.includes('BENDAHARA_KOPERASI') || s.includes('BENDAHARA KOPERASI')) return 'BENDAHARA_KOPERASI';
  if (s.includes('SEKRETARIS_KOPERASI') || s.includes('SEKRETARIS KOPERASI')) return 'SEKRETARIS_KOPERASI';
  if (s.includes('MANAJER_TOKO_KOPERASI') || s.includes('MANAJER KOPERASI') || s.includes('TOKO_KOPERASI') || s.includes('KASIR_KOPERASI')) return 'MANAJER_TOKO_KOPERASI';
  if (s.includes('PENGAWAS_KOPERASI') || s.includes('PENGAWAS KOPERASI')) return 'PENGAWAS_KOPERASI';
  if (s.includes('KOPERASI')) return 'KOPERASI';
  if (s.includes('PEMBIMBING_PKL') || (s.includes('PEMBIMBING') && s.includes('PKL'))) return 'PEMBIMBING_PKL';
  return s;
};

export const getUserPositions = (user: any): string[] => {
  if (!user) return [];
  const rawList: string[] = [];

  const roleName = typeof user?.role === 'string' ? user.role : user?.role?.name || user?.role_name;
  if (roleName) {
    rawList.push(String(roleName));
  }
  if (user?.tugas_tambahan) {
    rawList.push(String(user.tugas_tambahan));
  }
  if (user?.guru_profile?.tugas_tambahan) {
    rawList.push(String(user.guru_profile.tugas_tambahan));
  }

  if (Array.isArray(user?.position_codes)) {
    user.position_codes.forEach((p: any) => { if (p) rawList.push(String(p)); });
  }
  if (Array.isArray(user?.positions)) {
    user.positions.forEach((p: any) => {
      const code = p?.code || p?.name || p;
      if (code) rawList.push(String(code));
    });
  }
  if (Array.isArray(user?.guru_profile?.jabatan_list)) {
    user.guru_profile.jabatan_list.forEach((j: any) => { if (j) rawList.push(String(j)); });
  }
  if (user?.guru_profile?.jabatan) {
    rawList.push(String(user.guru_profile.jabatan));
  }
  if (user?.jabatan) {
    rawList.push(String(user.jabatan));
  }
  if (user?.guru_profile?.wali_kelas_di) {
    rawList.push('WALIKELAS');
  }
  if (user?.guru_profile?.is_pembimbing_pkl || (user as any)?.is_pembimbing_pkl) {
    rawList.push('PEMBIMBING_PKL');
  }
  if (Array.isArray(user?.capabilities)) {
    if (user.capabilities.includes('dashboard.view.walikelas')) rawList.push('WALIKELAS');
    if (user.capabilities.includes('dashboard.view.gerbang')) rawList.push('GERBANG');
    if (user.capabilities.includes('dashboard.view.kurikulum')) rawList.push('KURIKULUM');
  }

  const normalizedSet = new Set<string>();
  rawList.forEach((item) => {
    const norm = normalizePositionCode(item);
    if (norm) normalizedSet.add(norm);
  });

  return Array.from(normalizedSet);
};

export const resolveUserWorkspaces = (user: any, canFunc?: (cap: string) => boolean): RoleWorkspaceConfig[] => {
  if (!user) return [];
  const roleName = String(user?.role?.name || '').toUpperCase();
  if (roleName === 'ADMIN' || roleName === 'SUPERADMIN' || roleName.startsWith('PLATFORM_')) {
    return []; // Admins use full Master Suite
  }

  const available: RoleWorkspaceConfig[] = [];
  const userCaps = Array.isArray(user?.capabilities) ? user.capabilities : [];
  const userPositions = getUserPositions(user);

  if (roleName === 'SISWA') {
    const studentWs = ROLE_WORKSPACES.find(w => w.id === 'STUDENT_WORKSPACE');
    if (studentWs) available.push(studentWs);
  }

  // 1. PUSH STRUCTURAL POSITION WORKSPACES FIRST (Kurikulum, Wali Kelas, Kesiswaan, Sarpras, Hubin, TU, dll.)
  ROLE_WORKSPACES.forEach(ws => {
    if (ws.id !== 'TEACHER_WORKSPACE' && ws.id !== 'STUDENT_WORKSPACE' && (ws.requiredCapability || ws.requiredPositionCode)) {
      const hasCap = ws.requiredCapability 
        ? (canFunc ? canFunc(ws.requiredCapability) : userCaps.includes(ws.requiredCapability))
        : false;
      const hasPos = ws.requiredPositionCode
        ? userPositions.includes(ws.requiredPositionCode.toUpperCase())
        : false;

      if ((hasCap || hasPos) && !available.some(a => a.id === ws.id)) {
        available.push(ws);
      }
    }
  });

  return available;
};
