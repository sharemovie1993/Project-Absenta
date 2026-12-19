/**
 * 🌱 TRAE.AI System Tenant & Superadmin Seeder
 * --------------------------------------------
 * Digunakan untuk membuat data awal tenant "system"
 * beserta user superadmin global.
 *
 * Schema prisma sesuai dengan model:
 * Tenant, Role, User
 */

import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { seedPolicies } from './seed_policies';
import { seedJobdesk } from './seed_jobdesk';
import { seedSarprasCatalog } from './seed_sarpras_catalog';
import { seedMapelPresets } from './seed_mapel_presets';
import { seedKurikulumStandards } from './seed_kurikulum_standards';
import { seedJurusanPresets } from './seed_jurusan_presets';
import { seedCalendarPresets } from './seed_calendar_presets';
import { seedTopikPresets } from './seed_topik_presets';
import { seedAtpTemplates } from './seed_atp_templates';
import { seedBahanAjarPresets } from './seed_bahan_ajar_modul1';

import { strukturOrganisasiService } from '../../modules/academic/struktur-organisasi/services/struktur-organisasi.service';
import { seedDefaultJenisKegiatanForTenant } from '../../modules/academic/jenis-kegiatan-master/services/jenis-kegiatan-master.service';
import { syncLicensePackages } from '../../scripts/sync-license-packages-to-db';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Memulai proses seed data awal TRAE.AI ...');

  // 1️⃣ Buat tenant "system" secara manual (id = 'system')
  const systemTenant = await prisma.tenant.upsert({
    where: { id: 'system' },
    update: {},
    create: {
      id: 'system',
      name: 'System Tenant',
      status: 'ACTIVE',
    },
  });
  console.log(`✅ Tenant "system" siap. ID: ${systemTenant.id}`);

  // 1.2️⃣ RUN POLICY SEEDER (RBAC Baseline)
  // Ini harus dijalankan pertama agar Role & Permission siap sebelum digunakan User
  console.log('🔐 Menjalankan Policy Engine seeding (Role & Permissions)...');
  await seedPolicies();
  console.log('✅ Policy Engine seeding selesai.');

  // 1.5️⃣ Cleanup Junk Data (Dummy/Brutal Roles)
  console.log('🧹 Cleaning up junk roles...');
  try {
    const junkRoleNames = ['Dummy Role', 'Brutal Role', 'Role 1'];
    const junkRoles = await prisma.role.findMany({
      where: { name: { in: junkRoleNames } }
    });

    if (junkRoles.length > 0) {
      const junkRoleIds = junkRoles.map(r => r.id);
      // Delete users with these roles first
      await prisma.user.deleteMany({
        where: { role_id: { in: junkRoleIds } }
      });
      // Delete the roles
      await prisma.role.deleteMany({
        where: { id: { in: junkRoleIds } }
      });
      console.log(`✅ Deleted ${junkRoles.length} junk roles.`);
    }
  } catch (error) {
    console.warn('⚠️ Failed to cleanup junk roles:', error);
  }

  // 2️⃣ Get Superadmin Role (Created by seedPolicies)
  const superadminRole = await prisma.role.findFirst({
    where: { name: 'SUPERADMIN', tenant_id: 'system' },
  });

  if (!superadminRole) {
    throw new Error('SUPERADMIN role not found after seeding policies');
  }

  // 3️⃣ Hash password default superadmin
  const hashedPassword = await bcrypt.hash('superadmin123', 10);

  // 4️⃣ Buat user superadmin (terkait tenant system)
  await prisma.user.upsert({
    where: {
      tenant_id_email: {
        tenant_id: 'system',
        email: 'superadmin@system.com',
      },
    },
    update: {
      email_verified: true,
      role_id: superadminRole.id,
    },
    create: {
      tenant_id: 'system',
      email: 'superadmin@system.com',
      password: hashedPassword,
      full_name: 'System Superadmin',
      role_id: superadminRole.id,
      status: 'ACTIVE',
      email_verified: true,
    },
  });
  console.log(`✅ User superadmin@system.com berhasil dibuat.`);

  // 5️⃣ Upsert Global System Config (app_name bersifat global)
  console.log('🛠️ Upserting Global System Config...');
  const globalConfig = await prisma.systemConfig.upsert({
    where: { id: (await prisma.systemConfig.findFirst({ where: { tenant_id: null } }))?.id || '' },
    update: {
      app_name: 'Absenta.id',
      default_language: 'id',
      timezone: 'Asia/Jakarta',
      date_format: 'DD/MM/YYYY',
      favicon_url: 'https://api.absenta.id/uploads/424055c6c317335ab7ddf6e5c4c7b606.png',
      logo_url: 'https://api.absenta.id/uploads/efa451e2de59282485b6059d4aefcd02.png',
      support_email: 'support@absenta.id',
      support_phone: '087779937341',
      company_address: 'Jl. Cibogo Girang, Plered, Purwakarta, Jawa Barat 41162',
      company_email_billing: 'billing@absenta.id',
      company_legal_name: 'PT BARAYA TEKNOLOGI INDONESIA',
      company_npwp: '128484128409000',
      company_signature_name: 'DEWI NURHASANAH',
      company_signature_title: 'Direktur',
      company_trade_name: 'Baraya Teknologi',
      is_active: true,
      tenant_id: null,
    },
    create: {
      app_name: 'Absenta.id',
      default_language: 'id',
      timezone: 'Asia/Jakarta',
      date_format: 'DD/MM/YYYY',
      favicon_url: 'https://api.absenta.id/uploads/424055c6c317335ab7ddf6e5c4c7b606.png',
      logo_url: 'https://api.absenta.id/uploads/efa451e2de59282485b6059d4aefcd02.png',
      support_email: 'support@absenta.id',
      support_phone: '087779937341',
      company_address: 'Jl. Cibogo Girang, Plered, Purwakarta, Jawa Barat 41162',
      company_email_billing: 'billing@absenta.id',
      company_legal_name: 'PT BARAYA TEKNOLOGI INDONESIA',
      company_npwp: '128484128409000',
      company_signature_name: 'DEWI NURHASANAH',
      company_signature_title: 'Direktur',
      company_trade_name: 'Baraya Teknologi',
      is_active: true,
      tenant_id: null,
    },
  }).catch(async () => {
    // Fallback: if upsert failed due to where.id empty, create/find manually
    const existingGlobal = await prisma.systemConfig.findFirst({ where: { tenant_id: null } });
    if (existingGlobal) {
      return prisma.systemConfig.update({
        where: { id: existingGlobal.id },
        data: {
          app_name: 'Absenta.id',
          default_language: 'id',
          timezone: 'Asia/Jakarta',
          date_format: 'DD/MM/YYYY',
          favicon_url: 'https://api.absenta.id/uploads/424055c6c317335ab7ddf6e5c4c7b606.png',
          logo_url: 'https://api.absenta.id/uploads/efa451e2de59282485b6059d4aefcd02.png',
          support_email: 'support@absenta.id',
          support_phone: '087779937341',
          company_address: 'Jl. Cibogo Girang, Plered, Purwakarta, Jawa Barat 41162',
          company_email_billing: 'billing@absenta.id',
          company_legal_name: 'PT BARAYA TEKNOLOGI INDONESIA',
          company_npwp: '128484128409000',
          company_signature_name: 'DEWI NURHASANAH',
          company_signature_title: 'Direktur',
          company_trade_name: 'Baraya Teknologi',
          is_active: true,
          tenant_id: null,
        },
      });
    }
    return prisma.systemConfig.create({
      data: {
        app_name: 'Absenta.id',
        default_language: 'id',
        timezone: 'Asia/Jakarta',
        date_format: 'DD/MM/YYYY',
        favicon_url: 'https://api.absenta.id/uploads/424055c6c317335ab7ddf6e5c4c7b606.png',
        logo_url: 'https://api.absenta.id/uploads/efa451e2de59282485b6059d4aefcd02.png',
        support_email: 'support@absenta.id',
        support_phone: '087779937341',
        company_address: 'Jl. Cibogo Girang, Plered, Purwakarta, Jawa Barat 41162',
        company_email_billing: 'billing@absenta.id',
        company_legal_name: 'PT BARAYA TEKNOLOGI INDONESIA',
        company_npwp: '128484128409000',
        company_signature_name: 'DEWI NURHASANAH',
        company_signature_title: 'Direktur',
        company_trade_name: 'Baraya Teknologi',
        is_active: true,
        tenant_id: null,
      },
    });
  });
  console.log(`✅ Global System Config siap dengan app_name: ${globalConfig.app_name}`);

  // 6️⃣ Seed Menu & Role Permissions berdasarkan struktur navigasi frontend
  console.log('🧹 Cleaning up old menu data for a fresh start...');
  await prisma.menuRole.deleteMany({});
  await prisma.menu.deleteMany({});
  console.log('✅ Menu tables cleaned.');

  console.log('🧭 Menyusun seed Menu berdasarkan navigasi Premium saat ini...');

  type NavItem = {
    label: string;
    icon?: string | null;
    path: string | null;
    type?: string | null;
    required_capability?: string | null;
    requires_petugas_active?: boolean;
    required_features?: string[] | null;
    children?: NavItem[];
    order?: number;
  };

  // CANONICAL MENU STRUCTURE (Clean Single-Entity Standarized Structure with Workflow Cluster Dividers)
  const NAV_ITEMS: NavItem[] = [
    // --- DATA MASTER ---
    {
      label: 'DATA MASTER', icon: 'Database', path: null, required_features: ['CORE'], order: 10, children: [
        // Klaster 1: Master Data Pokok
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/academic', required_capability: 'academic.students.view.list' },
        { label: 'Tahun Ajaran', icon: 'Calendar', path: '/academic/tahun-pelajaran', required_capability: 'academic.years.view.list' },
        { label: 'Semester', icon: 'Clock', path: '/academic/semester', required_capability: 'academic.semesters.view.list' },
        { label: 'Jurusan', icon: 'Briefcase', path: '/academic/jurusan', required_capability: 'academic.structures.view.list' },
        { label: 'Daftar Kelas', icon: 'Users', path: '/academic/kelas', required_capability: 'academic.structures.view.list' },
        { label: 'Mata Pelajaran', icon: 'BookOpen', path: '/academic/mapel', required_capability: 'academic.subjects.view.list' },
        { label: 'Guru & Staf', icon: 'UserCog', path: '/academic/guru', required_capability: 'academic.teachers.view.list' },
        { label: 'Data Siswa', icon: 'GraduationCap', path: '/academic/siswa', required_capability: 'academic.students.view.list' },
        { label: 'Siswa Akademik', icon: 'UserCheck', path: '/academic/registrasi-siswa', required_capability: 'academic.students.view.list' },
        { label: 'Integrasi Dapodik', icon: 'Database', path: '/academic/dapodik', required_capability: 'academic.dapodik.view' },
        { label: 'Dokumen', icon: 'FileText', path: '/documents', required_capability: 'documents.view.list' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Persiapan & Tata Kelola
        { label: 'Berkas PTK', icon: 'Archive', path: '/documents/member-docs', required_capability: 'academic.students.view.detail' },
        { label: 'Jenis Kegiatan', icon: 'Activity', path: '/academic/jenis-kegiatan', required_capability: 'academic.activities.types.manage' },
        { label: 'Struktur Organisasi', icon: 'Network', path: '/academic/struktur-organisasi', required_capability: 'academic.structures.view.list' },
        { label: 'Kenaikan Kelas', icon: 'Move', path: '/academic/transition', required_capability: 'academic.students.manage, academic.structures.view.list' },
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/academic/prep-checklist', required_capability: 'academic.years.view.list' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Log Aktivitas
        { label: 'Log Aktivitas', icon: 'History', path: '/academic/staff-logs', required_capability: 'core.sekolah.view.profile' },
      ]
    },

    // --- KURIKULUM ---
    {
      label: 'KURIKULUM', icon: 'Layout', path: null, required_features: ['CORE'], order: 12, children: [
        // Klaster 1: Master & Struktur KBM
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/kurikulum/dashboard', required_capability: 'academic.manage.academic, academic.teaching.view' },
        { label: 'Struktur Kurikulum', icon: 'Layout', path: '/kurikulum/struktur', required_capability: 'academic.manage.academic, academic.structures.view.list' },
        { label: 'Ploting Guru', icon: 'ListChecks', path: '/kurikulum/guru-mapel', required_capability: 'academic.teaching.manage, academic.teaching.view' },
        { label: 'Beban Mengajar', icon: 'Layers', path: '/kurikulum/jadwal-kontrak-kbm', required_capability: 'academic.teaching.view, academic.manage.academic' },
        { label: 'Wali Kelas', icon: 'UserCheck', path: '/kurikulum/wali-kelas', required_capability: 'academic.homeroom.manage' },
        { label: 'Kalender Akademik', icon: 'CalendarDays', path: '/kurikulum/kalender', required_capability: 'academic.years.view.list, academic.manage.academic, academic.teaching.view' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Manajemen Jadwal Pelajaran
        { label: 'Jam Pelajaran', icon: 'Clock', path: '/kurikulum/jam-kbm', required_capability: 'academic.schedules.manage, academic.manage.academic, academic.schedules.view.list' },
        { label: 'Jadwal KBM', icon: 'Calendar', path: '/kurikulum/jadwal', required_capability: 'academic.schedules.view.list, academic.manage.academic, academic.teaching.view' },
        { label: 'Delegasi Pengajar', icon: 'Sparkles', path: '/kurikulum/jadwal-delegasi', required_capability: 'academic.schedules.manage, academic.schedules.view.list, academic.manage.academic' },
        { label: 'Jadwal Piket', icon: 'ShieldCheck', path: '/kurikulum/jadwal-piket', required_capability: 'academic.schedules.view.list, academic.manage.academic, attendance.piket.view' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Pembelajaran & Perangkat
        { label: 'Perangkat Ajar', icon: 'FileText', path: '/kurikulum/perangkat', required_capability: 'academic.teaching.view, academic.manage.academic' },
        { label: 'Rekap KBM', icon: 'BarChart2', path: '/kurikulum/rekap-kbm', required_capability: 'academic.teaching.rekap, academic.manage.academic' },
        { label: 'Dokumen KOSP', icon: 'Sparkles', path: '/kurikulum/kosp-builder', required_capability: 'academic.manage.academic, academic.structures.view.list' },
        { label: 'RKJM / RKT / RKAS', icon: 'FileSpreadsheet', path: '/perencanaan-sekolah', required_capability: 'perencanaan.view, perencanaan.manage, academic.manage.academic' },
        // Divider 3
        { label: 'divider', icon: null, path: null },
        // Klaster 4: Supervisi & Evaluasi
        { label: 'Supervisi Guru', icon: 'ShieldCheck', path: '/kurikulum/supervisi', required_capability: 'curriculum.supervision.manage, curriculum.supervision.view.schedule' },
        { label: 'Evaluasi Kinerja', icon: 'Award', path: '/kurikulum/evaluasi-kinerja', required_capability: 'academic.teaching.view, academic.manage.academic, curriculum.supervision.manage' },
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/kurikulum/cetak-berkas', required_capability: 'academic.manage.academic' },
      ]
    },

    // --- KESISWAAN ---
    {
      label: 'KESISWAAN', icon: 'Users', path: null, required_features: ['CORE'], order: 15, children: [
        // Klaster 1: Pencatatan Siswa Harian
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/kesiswaan/monitoring', required_capability: 'dashboard.view.kesiswaan' },
        { label: 'Meja Piket', icon: 'ClipboardCheck', path: '/kesiswaan/piket', required_capability: 'attendance.piket.view, attendance.piket.manage' },
        { label: 'Pelanggaran Siswa', icon: 'AlertTriangle', path: '/kesiswaan/pelanggaran', required_capability: 'affairs.violations.view.list, affairs.violations.manage' },
        { label: 'Prestasi Siswa', icon: 'Trophy', path: '/kesiswaan/prestasi', required_capability: 'affairs.achievements.view.list, affairs.achievements.create' },
        { label: 'Program Ketarunaan', icon: 'Shield', path: '/kesiswaan/program-ketarunaan', required_capability: 'attendance.sessions.view.list, dashboard.view.kesiswaan' },
        { label: 'Pembiasaan Dhuha', icon: 'Moon', path: '/kesiswaan/program-dhuha', required_capability: 'attendance.sessions.view.list, dashboard.view.kesiswaan' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Agenda & Kebijakan Poin
        { label: 'Agenda Kesiswaan', icon: 'Calendar', path: '/kesiswaan/jadwal-kegiatan', required_capability: 'attendance.schedules.view.list, dashboard.view.kesiswaan' },
        { label: 'Pembina Upacara', icon: 'Award', path: '/kesiswaan/pembina-upacara', required_capability: 'attendance.schedules.view.list, dashboard.view.kesiswaan' },
        { label: 'Master Poin', icon: 'List', path: '/kesiswaan/jenis-pelanggaran', required_capability: 'affairs.violation.types.manage, dashboard.view.kesiswaan' },
        { label: 'Pengaturan', icon: 'Settings', path: '/kesiswaan/settings', required_capability: 'affairs.violation.types.manage, dashboard.view.kesiswaan' },
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/kesiswaan/cetak-berkas', required_capability: 'dashboard.view.kesiswaan' },
      ]
    },

    // --- ABSENSI ---
    {
      label: 'ABSENSI', icon: 'Clock', path: null, required_features: ['ABSENSI'], order: 20, children: [
        // Klaster 1: Operasional Presensi & Monitoring Real-Time
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/attendance/dashboard', required_capability: 'attendance.manage.session, attendance.sessions.create' },
        { label: 'Ruang Operasional', icon: 'Scan', path: '/attendance/ops', required_capability: 'attendance.gate.tap.entry, attendance.sessions.create' },
        { label: 'Pantau Kelas', icon: 'Activity', path: '/attendance/monitoring', required_capability: 'attendance.sessions.view.list, academic.teaching.view' },
        { label: 'Pantau Guru', icon: 'UserCheck', path: '/attendance/guru-monitoring', required_capability: 'attendance.sessions.view.list, academic.teaching.view' },
        { label: 'Presensi Saya', icon: 'User', path: '/attendance/my-attendance', required_capability: 'attendance.sessions.view.list, academic.teaching.view' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Rekapitulasi & Berkas
        { label: 'Rekap Presensi', icon: 'Calendar', path: '/attendance/rekap', required_capability: 'attendance.recap.view.daily, attendance.recap.view.monthly, attendance.recap.view.global' },
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/attendance/cetak-berkas', required_capability: 'attendance.sessions.view.list' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Infrastruktur & Jam Kerja
        { label: 'Petugas Absen', icon: 'UserCheck', path: '/attendance/petugas', required_capability: 'attendance.manage.session, core.users.create' },
        { label: 'Mesin Scanner', icon: 'Cpu', path: '/attendance/devices', required_capability: 'attendance.manage.session' },
        { label: 'Perekaman Wajah', icon: 'Camera', path: '/attendance/rekam-wajah', required_capability: 'attendance.manage.session, attendance.gate.face.verify' },
        { label: 'Dispensasi', icon: 'CalendarDays', path: '/attendance/settings', required_capability: 'attendance.manage.session' },
        { label: 'Log Akses Gerbang', icon: 'ShieldCheck', path: '/attendance/log-akses', required_capability: 'attendance.gate.view.logs, attendance.gate.tap.entry, attendance.sessions.create' },
      ]
    },

    // --- PERSURATAN ---
    {
      label: 'PERSURATAN', icon: 'Mail', path: null, required_features: ['CORE'], order: 22, children: [
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/correspondence/dashboard', required_capability: 'correspondence.inbox.view' },
        { label: 'divider', icon: null, path: null },
        { label: 'Surat Masuk', icon: 'Inbox', path: '/correspondence/surat-masuk', required_capability: 'correspondence.inbox.view' },
        { label: 'Surat Keluar', icon: 'Send', path: '/correspondence/surat-keluar', required_capability: 'correspondence.outbox.view' },
        { label: 'divider', icon: null, path: null },
        { label: 'Buku Agenda', icon: 'Archive', path: '/correspondence/templates', required_capability: 'correspondence.inbox.view' },
      ]
    },

    // --- BP/BK ---
    {
      label: 'BP/BK', icon: 'HeartHandshake', path: null, required_features: ['BPBK'], order: 25, children: [
        // Klaster 1: Layanan Konseling & Kasus
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/bpbk/dashboard', required_capability: 'bk.cases.view.list, bk.counseling.view.list' },
        { label: 'Buku Kasus', icon: 'Folder', path: '/bpbk/siswa', required_capability: 'bk.cases.view.list' },
        { label: 'Deteksi Dini', icon: 'AlertTriangle', path: '/bpbk/cases', required_capability: 'bk.cases.view.list' },
        { label: 'Konseling Siswa', icon: 'HeartHandshake', path: '/bpbk/konseling', required_capability: 'bk.counseling.view.list' },
        { label: 'Rujukan Kasus', icon: 'Send', path: '/bpbk/rujukan', required_capability: 'bk.referrals.view.list, bk.referrals.create' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Intervensi & Home Visit
        { label: 'Panggilan Ortu', icon: 'Mail', path: '/bpbk/pemanggilan', required_capability: 'bk.summons.view.list, bk.summons.manage' },
        { label: 'Home Visit', icon: 'Home', path: '/bpbk/homevisit', required_capability: 'bk.homevisit.view.list, bk.homevisit.manage' },
        { label: 'Minat & Bakat', icon: 'ClipboardList', path: '/bpbk/asesmen', required_capability: 'bk.assessment.view.list' },
        { label: 'SNBP & Peminatan', icon: 'GraduationCap', path: '/bpbk/snbp-eligible', required_capability: 'bk.snbp.view' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Laporan & Dokumentasi
        { label: 'Laporan BK', icon: 'BarChart3', path: '/bpbk/reports', required_capability: 'bk.reports.view' },
        { label: 'Log Aktivitas', icon: 'History', path: '/bpbk/audit', required_capability: 'bk.audit.view' },
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/bpbk/cetak-berkas', required_capability: 'bk.reports.view' },
      ]
    },

    // --- HUBIN ---
    {
      label: 'HUBIN', icon: 'Handshake', path: null, required_features: ['HUBIN'], order: 30, children: [
        // Klaster 1: Magang & PKL DU/DI
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/hubin/dashboard', required_capability: 'dashboard.view.hubin' },
        { label: 'Mitra Industri', icon: 'Building2', path: '/hubin/mitra', required_capability: 'hubin.partners.manage, hubin.mou.view.list' },
        { label: 'Plot & Pantau PKL', icon: 'Users', path: '/hubin/penempatan', required_capability: 'hubin.pkl.manage, hubin.pkl.view.list, hubin.guidance.manage' },
        { label: 'Presensi PKL', icon: 'Clock', path: '/hubin/absensi', required_capability: 'hubin.self.pkl, hubin.absensi.view.history, hubin.pkl.view.list' },
        { label: 'Nilai PKL', icon: 'Award', path: '/hubin/nilai-pkl', required_capability: 'hubin.pkl.manage, hubin.guidance.manage, hubin.pkl.view.list' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Karir, BKK, Alumni & TEFA
        { label: 'Bursa Kerja (BKK)', icon: 'Briefcase', path: '/hubin/bkk', required_capability: 'hubin.self.bkk, hubin.bkk.manage, hubin.lamaran.manage, hubin.partners.manage, hubin.pkl.view.list' },
        { label: 'Tracer Study', icon: 'GraduationCap', path: '/hubin/tracer', required_capability: 'hubin.self.tracer, hubin.tracer.view, hubin.partners.manage' },
        { label: 'Teaching Factory', icon: 'Hammer', path: '/hubin/tefa', required_capability: 'hubin.tefa.manage' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Berkas & Pengaturan
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/hubin/cetak-berkas', required_capability: 'hubin.pkl.view.list, hubin.guidance.manage' },
        { label: 'Pengaturan', icon: 'Settings', path: '/hubin/settings', required_capability: 'hubin.partners.manage, hubin.pkl.manage' },
      ]
    },

    // --- SARPRAS ---
    {
      label: 'SARPRAS', icon: 'Package', path: null, required_features: ['SARPRAS'], order: 35, children: [
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/sarpras/dashboard', required_capability: 'sarpras.inventory.view.list, dashboard.view.sarpras' },
        { label: 'divider', icon: null, path: null },
        { label: 'Inventaris Barang', icon: 'Archive', path: '/sarpras/inventory', required_capability: 'sarpras.inventory.view.list' },
        { label: 'Peminjaman Alat', icon: 'ArrowUpCircle', path: '/sarpras/loans', required_capability: 'sarpras.loans.view.list' },
        { label: 'Perbaikan Alat', icon: 'Wrench', path: '/sarpras/maintenance', required_capability: 'sarpras.repairs.view.list' },
        { label: 'divider', icon: null, path: null },
        { label: 'Cetak Berkas', icon: 'ClipboardList', path: '/sarpras/cetak-berkas', required_capability: 'sarpras.inventory.view.list' },
      ]
    },

    // --- RAPOR ---
    {
      label: 'RAPOR', icon: 'BookOpen', path: null, required_features: ['CORE'], order: 38, children: [
        { label: 'Input Nilai', icon: 'Award', path: '/rapor/nilai', required_capability: 'academic.teaching.view, academic.homeroom.manage' },
        { label: 'Cetak Rapor', icon: 'Printer', path: '/rapor/cetak', required_capability: 'dashboard.view.walikelas, academic.homeroom.manage' },
        { label: 'Projek P5', icon: 'Layers', path: '/rapor/p5', required_capability: 'academic.teaching.view, academic.manage.academic' },
        { label: 'Nilai Ekstrakurikuler', icon: 'Sparkles', path: '/rapor/eskul', required_capability: 'academic.activities.grades.manage, academic.activities.grades.view, academic.teaching.view, academic.homeroom.manage, academic.manage.academic' },
        { label: 'Nilai PKL', icon: 'Briefcase', path: '/rapor/pkl', required_capability: 'hubin.pkl.manage, hubin.guidance.manage, hubin.pkl.view.list, academic.homeroom.manage, academic.manage.academic' },
        { label: 'divider', icon: null, path: null },
        { label: 'Pengaturan Dokumen', icon: 'Settings', path: '/rapor/settings', required_capability: 'academic.manage.academic, dashboard.view.kepsek, core.sekolah.update.profile' },
      ]
    },

    // --- CBT ---
    {
      label: 'CBT', icon: 'Laptop', path: null, required_features: ['CORE'], order: 39, children: [
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/cbt/dashboard', required_capability: 'cbt.bank.view, cbt.jadwal.view' },
        { label: 'Bank Soal', icon: 'Database', path: '/cbt/bank-soal', required_capability: 'cbt.bank.view, cbt.bank.manage' },
        { label: 'Jadwal Ujian', icon: 'Calendar', path: '/cbt/jadwal', required_capability: 'cbt.jadwal.view, cbt.jadwal.manage' },
        { label: 'Sesi Ujian (Live)', icon: 'Activity', path: '/cbt/sesi', required_capability: 'cbt.sesi.monitor, cbt.jadwal.manage' },
        { label: 'Analisis & Hasil', icon: 'BarChart2', path: '/cbt/analisis', required_capability: 'cbt.analisis.view, cbt.bank.view' }
      ]
    },

    // --- KOPERASI ---
    {
      label: 'KOPERASI', icon: 'ShoppingCart', path: null, required_features: ['KOPERASI'], order: 40, children: [
        // Klaster 0 & 1: Ikhtisar Eksekutif, Layanan Anggota & Simpan Pinjam
        { label: 'Dashboard', icon: 'LayoutDashboard', path: '/cooperative/dashboard', required_capability: 'cooperative.dashboard.view.overview' },
        { label: 'Data Anggota', icon: 'Users', path: '/cooperative/members', required_capability: 'cooperative.members.view.list' },
        { label: 'Simpanan', icon: 'Wallet', path: '/cooperative/savings', required_capability: 'cooperative.savings.view.list, cooperative.savings.view.history' },
        { label: 'Pinjaman', icon: 'HeartHandshake', path: '/cooperative/loans', required_capability: 'cooperative.loans.view.list, cooperative.loans.apply' },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Perdagangan, Toko & Unit Usaha Komersial (Retail)
        { label: 'Data Pemasok', icon: 'Building2', path: '/cooperative/suppliers', required_capability: 'cooperative.suppliers.view.list' },
        { label: 'Data Barang', icon: 'Box', path: '/cooperative/products', required_capability: 'cooperative.store.products.view.list, cooperative.store.view.catalog' },
        { label: 'Voucher & Promo', icon: 'Tag', path: '/cooperative/vouchers', required_capability: 'cooperative.vouchers.view.list, cooperative.points.view' },
        { label: 'Kasir Toko', icon: 'ShoppingCart', path: '/cooperative/pos', required_capability: 'cooperative.store.orders.manage' },
        { label: 'Pulsa & Tagihan', icon: 'Zap', path: '/cooperative/ppob', required_capability: 'cooperative.ppob.manage.products, cooperative.ppob.transact' },
        { label: 'Laporan Penjualan', icon: 'BarChart2', path: '/cooperative/sales-report', required_capability: 'cooperative.store.transactions.view' },
        { label: 'Laporan Stok', icon: 'ClipboardList', path: '/cooperative/inventory-report', required_capability: 'cooperative.store.inventory.manage' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Keuangan Terpadu, Aset & Pertanggungjawaban
        { label: 'Kas & Bank', icon: 'Landmark', path: '/cooperative/cash-bank', required_capability: 'cooperative.reports.view.financial' },
        { label: 'Bagan Akun (COA)', icon: 'FolderTree', path: '/cooperative/chart-of-accounts', required_capability: 'cooperative.reports.view.financial' },
        { label: 'Aset Koperasi', icon: 'Package', path: '/cooperative/assets', required_capability: 'cooperative.assets.view.list' },
        { label: 'Laporan Keuangan', icon: 'FilePieChart', path: '/cooperative/reports', required_capability: 'cooperative.reports.view.financial' },
        { label: 'Sisa Hasil Usaha', icon: 'Award', path: '/cooperative/shu', required_capability: 'cooperative.shu.view.report' },
        { label: 'Rapat Anggota (RAT)', icon: 'Vote', path: '/cooperative/rat', required_capability: 'cooperative.rat.manage, cooperative.rat.view, cooperative.rat.vote' },
        // Divider 3
        { label: 'divider', icon: null, path: null },
        // Klaster 4: Komunikasi Anggota & Pengaturan Tata Kelola
        { label: 'Pengumuman', icon: 'Bell', path: '/cooperative/announcements', required_capability: 'cooperative.announcements.view.list' },
        { label: 'Pusat Bantuan', icon: 'MessageSquare', path: '/cooperative/tickets', required_capability: 'cooperative.tickets.view.list, cooperative.tickets.create' },
        { label: 'Pengaturan', icon: 'Settings', path: '/cooperative/settings', required_capability: 'cooperative.settings.view' },
      ]
    },

    // --- SISTEM ---
    {
      label: 'SISTEM', icon: 'Shield', path: null, required_features: ['CORE'], order: 50, children: [
        // Klaster 1: Identitas & Pengguna
        { label: 'Profil Sekolah', icon: 'Building2', path: '/settings', required_capability: 'core.sekolah.view.profile, core.system.config.update' },
        { label: 'Daftar Pengguna', icon: 'UserCog', path: '/users', required_capability: 'core.users.create' },
        { label: 'Pengaturan', icon: 'Settings', path: '/settings', required_capability: 'core.system.config.update, core.sekolah.view.profile' },
        { label: 'Gateway WhatsApp', icon: 'MessageSquare', path: '/settings/whatsapp', required_capability: 'whatsapp.manage.config', required_features: ['WHATSAPP'] },
        // Divider 1
        { label: 'divider', icon: null, path: null },
        // Klaster 2: Pemeliharaan & Data
        { label: 'Cadangan Data', icon: 'Database', path: '/settings/backup', required_capability: 'academic.backups.create' },
        // Divider 2
        { label: 'divider', icon: null, path: null },
        // Klaster 3: Layanan & Bantuan
        { label: 'Langganan', icon: 'Crown', path: '/service-center', required_capability: 'billing.subscriptions.view.active' },
        { label: 'Kepatuhan Sistem', icon: 'Smartphone', path: '/management/platform-compliance', required_capability: 'core.system.config.update, core.sekolah.view.profile' },
        { label: 'Bantuan Teknis', icon: 'HelpCircle', path: '/support', required_capability: 'support.tickets.view, core.sekolah.view.profile' },
      ]
    },
  ];

  const PLATFORM_NAV_ITEMS: NavItem[] = [
    { label: 'Kelola Tenant', icon: 'Users', path: '/tenants', required_capability: 'superadmin.tenants.manage', order: 100 },
    {
      label: 'PRESET GLOBAL',
      icon: 'LayoutTemplate',
      path: null,
      required_capability: null,
      order: 110,
      children: [
        { label: 'Preset Mapel', icon: 'BookOpen', path: '/superadmin/mapel-presets', required_capability: 'superadmin.tenants.manage' },
        { label: 'Preset Topik', icon: 'Sparkles', path: '/superadmin/topik-presets', required_capability: 'superadmin.tenants.manage' },
        { label: 'Katalog Modul', icon: 'Library', path: '/superadmin/library-templates', required_capability: 'superadmin.tenants.manage' },
        { label: 'Preset Jurusan', icon: 'Briefcase', path: '/superadmin/jurusan-presets', required_capability: 'superadmin.tenants.manage' },
        { label: 'Preset Kalender', icon: 'Calendar', path: '/superadmin/calendar-presets', required_capability: 'superadmin.tenants.manage' },
        { label: 'Standar JP', icon: 'Clock', path: '/superadmin/kurikulum-standards', required_capability: 'superadmin.tenants.manage' },
        { label: 'Master Wilayah', icon: 'MapPin', path: '/superadmin/wilayah', required_capability: 'superadmin.tenants.manage' },
      ],
    },
    {
      label: 'Billing & Langganan',
      icon: 'Crown',
      path: null,
      required_capability: null,
      order: 115,
      children: [
        { label: 'Service Center', icon: 'Crown', path: '/service-center', required_capability: 'billing.my.subscription.view' },
        { label: 'Katalog Layanan', icon: 'Package', path: '/catalog', required_capability: 'billing.my.subscription.view' },
        { label: 'Kalkulator RAB', icon: 'Calculator', path: '/billing/rab-calculator', required_capability: null },
      ],
    },
    {
      label: 'Infrastruktur & Server',
      icon: 'Cpu',
      path: null,
      required_capability: null,
      order: 120,
      children: [
        { label: 'Cadangan Sistem', icon: 'Archive', path: '/superadmin/backups', required_capability: 'academic.backups.view.list' },
        { label: 'System Update', icon: 'RefreshCw', path: '/settings/system-update', required_capability: 'core.sekolah.update.profile' },
        { label: 'Easy Tunnel', icon: 'Wifi', path: '/settings/easy-tunnel', required_capability: 'core.sekolah.update.profile' },
        { label: 'Backup Sekolah', icon: 'Database', path: '/settings/backup', required_capability: 'academic.backups.view.list' },
        { label: 'Pengaturan WhatsApp', icon: 'MessageSquare', path: '/settings/whatsapp', required_capability: 'core.tenants.update' },
      ],
    },
    {
      label: 'Manajemen & Kontrol Akses',
      icon: 'Shield',
      path: null,
      required_capability: null,
      order: 130,
      children: [
        { label: 'Kelola Menu', icon: 'Sliders', path: '/management/menus', required_capability: 'core.menu.view.list' },
        { label: 'Hak Akses & Role', icon: 'UserCog', path: '/management/roles', required_capability: 'superadmin.security.roles.view' },
        { label: 'Kepatuhan Platform', icon: 'ShieldCheck', path: '/management/platform-compliance', required_capability: null },
        { label: 'CMS Web Sekolah', icon: 'Globe', path: '/management/web-sekolah', required_capability: null },
        { label: 'Components Demo', icon: 'LayoutGrid', path: '/components-demo', required_capability: null },
      ],
    }
  ];
  const seededMenus: Array<{ id: string; name: string; path: string | null }> = [];

  // Helper: Upsert Menu Item
  const upsertMenu = async (scope: 'TENANT' | 'PLATFORM', item: NavItem, order: number, parentId?: string) => {
    let existing = null;
    if (item.path) {
      existing = await prisma.menu.findFirst({
        where: {
          path: item.path,
          name: item.label,
          parent_id: parentId ?? null,
          scope
        }
      });
    } else if (item.label === 'divider') {
      existing = await prisma.menu.findFirst({ where: { order, scope, name: 'divider' } });
    } else {
      existing = await prisma.menu.findFirst({
        where: {
          name: item.label,
          parent_id: parentId ?? null,
          scope
        }
      });
    }

    if (existing) {
      const updated = await prisma.menu.update({
        where: { id: existing.id },
        data: {
          name: item.label,
          icon: item.icon,
          path: item.path,
          order,
          is_active: true,
          parent_id: parentId ?? null,
          required_capability: item.required_capability ?? null,
          required_features: item.required_features ? item.required_features : Prisma.DbNull,
          requires_petugas_active: item.requires_petugas_active ?? false,
          scope,
        },
      });
      seededMenus.push({ id: updated.id, name: updated.name, path: updated.path ?? null });
      return updated;
    } else {
      const created = await prisma.menu.create({
        data: {
          name: item.label,
          icon: item.icon,
          path: item.path,
          order,
          is_active: true,
          parent_id: parentId ?? null,
          required_capability: item.required_capability ?? null,
          required_features: item.required_features ? item.required_features : Prisma.DbNull,
          requires_petugas_active: item.requires_petugas_active ?? false,
          scope,
        },
      });
      seededMenus.push({ id: created.id, name: created.name, path: created.path ?? null });
      return created;
    }
  };

  console.log('🔄 Upserting Menus based on Canonical Structure...');

  const keepTenantMenuIds = new Set<string>();
  const keepPlatformMenuIds = new Set<string>();

  const seedTree = async (scope: 'TENANT' | 'PLATFORM', keep: Set<string>, items: NavItem[], parentId?: string) => {
    let i = 1;
    for (const item of items) {
      const desiredOrder = (item as any).order ?? i * 10;
      const menu = await upsertMenu(scope, item, desiredOrder, parentId);
      keep.add(menu.id);
      if (item.children && item.children.length > 0) {
        await seedTree(scope, keep, item.children, menu.id);
      }
      i++;
    }
  };

  await seedTree('TENANT', keepTenantMenuIds, NAV_ITEMS, undefined);
  await seedTree('PLATFORM', keepPlatformMenuIds, PLATFORM_NAV_ITEMS, undefined);

  console.log(`✅ Menu & Role permissions seeded. Total menu items: ${seededMenus.length}`);

  await prisma.menu.updateMany({
    where: { id: { notIn: Array.from(keepTenantMenuIds) }, scope: 'TENANT' },
    data: { is_active: false },
  });

  await prisma.menu.updateMany({
    where: { id: { notIn: Array.from(keepPlatformMenuIds) }, scope: 'PLATFORM' },
    data: { is_active: false },
  });

  // 6.2️⃣ Seed Modules (Categories)
  console.log('📦 Seeding Modules (Catalog Categories)...');
  const modulesToSeed = [
    { id: 'ABSENSI', name: 'Absensi', icon: 'Building2', order: 1, description: 'Sistem kehadiran cerdas dengan Face Recognition & Geofencing.' },
    { id: 'KOPERASI', name: 'Koperasi', icon: 'Wallet', order: 2, description: 'Manajemen anggota, simpanan, pinjaman, dan POS Koperasi.' },
    { id: 'SARPRAS', name: 'Inventory', icon: 'Package', order: 3, description: 'Otomasi inventaris sekolah, peminjaman aset, hingga perbaikan.' },
    { id: 'HUBIN', name: 'Hubin', icon: 'Handshake', order: 4, description: 'Manajemen kemitraan industri dan monitoring PKL siswa.' },
    { id: 'WHATSAPP', name: 'WhatsApp', icon: 'MessageSquare', order: 5, description: 'Layanan integrasi notifikasi WhatsApp otomatis untuk sekolah.' },
    { id: 'PAKET_LENGKAP', name: 'PAKET LENGKAP', icon: 'Sparkles', order: 0.1, description: 'Solusi lengkap sekolah digital dengan harga hemat.' },
    { id: 'CORE', name: 'Core Platform', icon: 'Home', order: 6, description: 'Data master siswa, guru, dan administrasi akademik sekolah.' },
  ];

  for (const m of modulesToSeed) {
    await prisma.module.upsert({
      where: { id: m.id },
      update: { name: m.name, icon: m.icon, order: m.order, description: m.description, is_active: true },
      create: { id: m.id, name: m.name, icon: m.icon, order: m.order, description: m.description, is_active: true }
    });
  }

  // Cleanup old modules
  const allowedModuleIds = modulesToSeed.map(m => m.id);
  await prisma.module.updateMany({
    where: { id: { notIn: allowedModuleIds } },
    data: { is_active: false }
  });

  console.log('✅ Modules seeded and old modules deactivated.');

  // const toPlanCode = (name: string): string => {
  //   return String(name || '')
  //     .trim()
  //     .toUpperCase()
  //     .replace(/[^A-Z0-9]+/g, '_')
  //     .replace(/^_+|_+$/g, '');
  // };



  // 1. FREE TRIAL PLAN (The "Core" Plan)
  let freeTrialPlan = await prisma.plan.findFirst({ where: { name: 'CORE_PLATFORM' } });

  if (!freeTrialPlan) {
    freeTrialPlan = await prisma.plan.create({
      data: {
        code: 'CORE_PLATFORM',
        service_code: 'CORE',
        module_id: 'CORE',
        name: 'CORE_PLATFORM',
        price_monthly: 0,
        price_yearly: 0,
        max_user: null, // null means Unlimited
        features_json: [],
        trial_days: 0,
        description: 'Platform Dasar (GRATIS): Kelola Data Siswa (Tanpa Batas), Guru, dan Struktur Akademik. Tidak termasuk fitur Absensi, Inventory, dan Koperasi.',
        is_active: true,
        is_public: true,
        currency: 'IDR',
        billing_period: 'MONTH',
        absensi_mode: 'MULTI_SESI'
      }
    });
    console.log(`✅ Plan "CORE_PLATFORM" berhasil dibuat. ID: ${freeTrialPlan.id}`);
  } else {
    freeTrialPlan = await prisma.plan.update({
      where: { id: freeTrialPlan.id },
      data: {
        code: 'CORE_PLATFORM',
        service_code: 'CORE',
        module_id: 'CORE',
        price_monthly: 0,
        price_yearly: 0,
        max_user: null, // null means Unlimited
        features_json: [],
        trial_days: 0,
        description: 'Platform Dasar (GRATIS): Kelola Data Siswa (Tanpa Batas), Guru, dan Struktur Akademik. Tidak termasuk fitur Absensi, Keuangan, dan Koperasi.',
        is_active: true,
        is_public: true,
        absensi_mode: 'MULTI_SESI'
      }
    });
    console.log(`✅ Plan "CORE_PLATFORM" diperbarui. ID: ${freeTrialPlan.id}`);
  }

  // 1.2. SEED THE 5 FREE ACADEMIC PLANS
  const academicPlans = [
    {
      id: 'ACADEMIC_MICRO_TAHUNAN',
      code: 'ACADEMIC_MICRO_TAHUNAN',
      service_code: 'CORE',
      module_id: 'CORE',
      name: 'Academic Core (Micro) - Tahunan',
      price_monthly: 0,
      price_yearly: 0,
      max_user: 100,
      features_json: [],
      description: 'Platform Dasar gratis kapasitas Micro (Maks. 100 Siswa Aktif)',
      is_active: true,
      is_public: true,
      currency: 'IDR',
      billing_period: 'YEAR' as any,
      absensi_mode: 'MULTI_SESI' as any,
      size_label: 'Micro',
      tier: 'BASIC'
    },
    {
      id: 'ACADEMIC_SMALL_TAHUNAN',
      code: 'ACADEMIC_SMALL_TAHUNAN',
      service_code: 'CORE',
      module_id: 'CORE',
      name: 'Academic Core (Small) - Tahunan',
      price_monthly: 0,
      price_yearly: 0,
      max_user: 300,
      features_json: [],
      description: 'Platform Dasar gratis kapasitas Small (Maks. 300 Siswa Aktif)',
      is_active: true,
      is_public: true,
      currency: 'IDR',
      billing_period: 'YEAR' as any,
      absensi_mode: 'MULTI_SESI' as any,
      size_label: 'Small',
      tier: 'BASIC'
    },
    {
      id: 'ACADEMIC_MEDIUM_TAHUNAN',
      code: 'ACADEMIC_MEDIUM_TAHUNAN',
      service_code: 'CORE',
      module_id: 'CORE',
      name: 'Academic Core (Medium) - Tahunan',
      price_monthly: 0,
      price_yearly: 0,
      max_user: 600,
      features_json: [],
      description: 'Platform Dasar gratis kapasitas Medium (Maks. 600 Siswa Aktif)',
      is_active: true,
      is_public: true,
      currency: 'IDR',
      billing_period: 'YEAR' as any,
      absensi_mode: 'MULTI_SESI' as any,
      size_label: 'Medium',
      tier: 'STANDARD'
    },
    {
      id: 'ACADEMIC_LARGE_TAHUNAN',
      code: 'ACADEMIC_LARGE_TAHUNAN',
      service_code: 'CORE',
      module_id: 'CORE',
      name: 'Academic Core (Large) - Tahunan',
      price_monthly: 0,
      price_yearly: 0,
      max_user: 1200,
      features_json: [],
      description: 'Platform Dasar gratis kapasitas Large (Maks. 1200 Siswa Aktif)',
      is_active: true,
      is_public: true,
      currency: 'IDR',
      billing_period: 'YEAR' as any,
      absensi_mode: 'MULTI_SESI' as any,
      size_label: 'Large',
      tier: 'ENTERPRISE'
    },
    {
      id: 'ACADEMIC_ENTERPRISE_TAHUNAN',
      code: 'ACADEMIC_ENTERPRISE_TAHUNAN',
      service_code: 'CORE',
      module_id: 'CORE',
      name: 'Academic Core (Enterprise) - Tahunan',
      price_monthly: 0,
      price_yearly: 0,
      max_user: null,
      features_json: [],
      description: 'Platform Dasar gratis kapasitas Enterprise (Tanpa Batasan Siswa)',
      is_active: true,
      is_public: true,
      currency: 'IDR',
      billing_period: 'YEAR' as any,
      absensi_mode: 'MULTI_SESI' as any,
      size_label: 'Enterprise',
      tier: 'ULTIMATE'
    }
  ];

  for (const plan of academicPlans) {
    const existing = await prisma.plan.findUnique({ where: { id: plan.id } });
    if (!existing) {
      await prisma.plan.create({ data: plan });
      console.log(`✅ Plan "${plan.id}" berhasil dibuat.`);
    } else {
      await prisma.plan.update({
        where: { id: plan.id },
        data: plan
      });
      console.log(`✅ Plan "${plan.id}" berhasil diperbarui.`);
    }
  }

  // 7.2. Sync Official Commercial Plans from Central SSOT License Server (Termasuk Koperasi harga baru & Paket Lengkap tanpa Koperasi)
  try {
    console.log('🔄 Menyelaraskan paket katalog resmi dari Central License Server (SSOT)...');
    await syncLicensePackages(prisma);
  } catch (err: any) {
    console.warn('⚠️ Gagal sinkronisasi dari License Server, melewati paket premium:', err?.message || err);
  }

  // 8️⃣ Seed Struktur Organisasi & Master Presets for all active tenants
  console.log('🌱 Seeding Struktur Organisasi for all active tenants...');
  const allTenants = await prisma.tenant.findMany({ where: { status: 'ACTIVE' } });

  for (const tenant of allTenants) {
    await strukturOrganisasiService.initializeTenant(tenant.id);
    await seedDefaultJenisKegiatanForTenant(tenant.id);
  }
  console.log(`✅ Struktur Organisasi & Jenis Kegiatan seeded for ${allTenants.length} tenants.`);

  console.log('🔐 Menjalankan Policy Engine seeding (Fase B: Permission & StrukturPermission)...');
  console.log('✅ Policy Engine seeding (Fase B) selesai.');

  // 9️⃣ Seed Jobdesk Dasar (Roles & Positions)
  await seedJobdesk();

  // 11️⃣ Seed Sarpras Global Catalog
  await seedSarprasCatalog(prisma);

  // 12️⃣ Seed Global Mapel Presets
  await seedMapelPresets(prisma);

  // 13️⃣ Seed Global Kurikulum Standards (Permendikbud 12/2024)
  await seedKurikulumStandards(prisma);

  // 14️⃣ Seed Global Program & Jurusan Presets
  await seedJurusanPresets(prisma);

  // 15️⃣ Seed Global Calendar Event Presets
  await seedCalendarPresets(prisma);

  // 16️⃣ Seed Global Topik Presets
  await seedTopikPresets(prisma);

  // 17️⃣ Seed Global ATP Templates (Kurikulum Merdeka)
  await seedAtpTemplates(prisma);

  // 18️⃣ Seed Global Bahan Ajar Presets (Digital Teaching Reader)
  await seedBahanAjarPresets(prisma);

  console.log('✨ Seed selesai!');

}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (e) => {
    console.error('❌ Terjadi kesalahan saat seeding:', e);
    await prisma.$disconnect();
    process.exit(1);
  });
