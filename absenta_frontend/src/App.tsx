import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { Toaster, toast } from 'react-hot-toast';

// Layouts
import MainLayout from './components/layout/MainLayout';
const AuthLayout = lazy(() => import('./components/layout/AuthLayout'));

// Core Components (Static)
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
import ProtectedRoute from './components/auth/ProtectedRoute';
import { PetugasRoute } from './components/auth/PetugasRoute';
import { Loader } from './components/ui/Loader';
import Button from './components/ui/Button';

import RoleSwitch from './components/routing/RoleSwitch';

// Context & Stores
import { useAuthStore } from './store/authStore';
import { ThemeProvider } from './providers/ThemeProvider';
import { ConfirmProvider } from '@/providers/ConfirmProvider';
import { SocketProvider } from './contexts/SocketContext';
import { EcosystemProvider } from './context/EcosystemContext';
import { LogService } from './utils/LogService';
import { loadActiveSystemConfig } from './services/systemConfig';
import { isCapacitorApp } from './services/serverConfig';
import { initOtaUpdateLifecycle } from './services/otaUpdateService';
import { initMobilePushNotifications } from './services/pushNotificationService';
import { StatusBar, Style } from '@capacitor/status-bar';
import { AttendanceErrorBoundary } from './components/attendance/AttendanceErrorBoundary';
import ScrollToTop from './components/common/ScrollToTop';
import GlobalOtaUpdateModal from './components/common/GlobalOtaUpdateModal';
import { useCbtRealtimeSync } from './components/cbt/cbtModeHelper';
const FloatingDemoSwitcher = lazy(() => import('./components/common/FloatingDemoSwitcher').then(m => ({ default: m.FloatingDemoSwitcher })));

// Lazy Loaded Pages
const CheckEmail = lazy(() => import('./pages/auth/CheckEmail'));
const RegisterTenant = lazy(() => import('./pages/auth/RegisterTenant'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordConfirmPage = lazy(() => import('./pages/auth/ResetPasswordConfirmPage'));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'));
const OnboardingDashboard = lazy(() => import('./pages/dashboard/OnboardingDashboard'));
const SuspendedPage = lazy(() => import('./pages/system/SuspendedPage'));
const CancelledPage = lazy(() => import('./pages/system/CancelledPage'));
const DashboardOverview = lazy(() => import('./pages/dashboard/DashboardOverview'));
const SiswaDashboard = lazy(() => import('./components/dashboard/roles/SiswaDashboard'));
// UnifiedStaffDashboard — entry point utama untuk Admin & Guru
const UnifiedStaffDashboardPage = lazy(() =>
  import('./components/dashboard/roles/UnifiedStaffDashboard').then(m => ({ default: m.UnifiedStaffDashboard }))
);
const CheckoutPage = lazy(() => import('./pages/billing/CheckoutPage'));
const ServiceCenterPage = lazy(() => import('./pages/billing/ServiceCenterPage'));
const CatalogPage = lazy(() => import('./pages/billing/CatalogPage'));
const RABCalculatorPage = lazy(() => import('./pages/billing/RABCalculatorPage').then(m => ({ default: m.RABCalculatorPage })));
const SIPLaHAuditVerifyPage = lazy(() => import('./pages/public/SIPLaHAuditVerifyPage'));
const PublicPortalPage = lazy(() => import('./pages/public/portal/PublicPortalPage'));
const PublicKotakSaranPage = lazy(() => import('./pages/public/PublicKotakSaranPage'));
const KotakSaranPage = lazy(() => import('./pages/saran/KotakSaranPage'));
const PublicPkksVisitasiPage = lazy(() => import('./pages/public/PublicPkksVisitasiPage'));
const PkksPortfolioPage = lazy(() => import('./pages/pkks/PkksPortfolioPage'));
const PerencanaanSekolahPage = lazy(() => import('./pages/perencanaan/PerencanaanSekolahPage'));
const PublicDenahRaporPage = lazy(() => import('./pages/public/PublicDenahRaporPage'));
const PublicArticleDetailPage = lazy(() => import('./pages/public/portal/PublicArticleDetailPage').then(m => ({ default: m.PublicArticleDetailPage })));
const PublicJurusanDetailPage = lazy(() => import('./pages/public/portal/PublicJurusanDetailPage').then(m => ({ default: m.PublicJurusanDetailPage })));
const PublicEskulShowcasePage = lazy(() => import('./pages/public/portal/PublicEskulShowcasePage').then(m => ({ default: m.PublicEskulShowcasePage })));
const PublicKaihPage = lazy(() => import('./pages/public/portal/programs/PublicKaihPage'));
const PublicKetarunaanPage = lazy(() => import('./pages/public/portal/programs/PublicKetarunaanPage'));
const PublicEkologiPage = lazy(() => import('./pages/public/portal/programs/PublicEkologiPage'));
const PublicEskulGlobalPage = lazy(() => import('./pages/public/portal/programs/PublicEskulGlobalPage'));
const PublicEskulDetailPage = lazy(() => import('./pages/public/portal/programs/PublicEskulDetailPage'));
const CbtPublicMatrixPage = lazy(() => import('./pages/public/CbtPublicMatrixPage'));
const PublicRaporProgressPage = lazy(() => import('./pages/public/PublicRaporProgressPage'));
const PublicExpoStandPage = lazy(() => import('./pages/public/PublicExpoStandPage'));
const ExpoGuestbookPage = lazy(() => import('./pages/academic/ExpoGuestbookPage'));
const AttendanceOpsPage = lazy(() => import('./pages/attendance/ops/AttendanceOpsPage'));
const MonitoringKbmPage = lazy(() => import('./pages/attendance/monitoring/MonitoringKbmPage'));
// Removed GerbangPage import

const UsersPage = lazy(() => import('./pages/users/UsersPage'));
const TenantsPage = lazy(() => import('./pages/tenants/TenantsPage'));
const BackupsPage = lazy(() => import('./pages/superadmin/BackupsPage'));
const MapelPresetsPage = lazy(() => import('./pages/superadmin/MapelPresetsPage'));
const TopikPresetsPage = lazy(() => import('./pages/superadmin/TopikPresetsPage'));
const LibraryTemplatesPage = lazy(() => import('./pages/superadmin/LibraryTemplatesPage'));
const CalendarPresetsPage = lazy(() => import('./pages/superadmin/CalendarPresetsPage'));

const KurikulumStandardsPage = lazy(() => import('./pages/superadmin/KurikulumStandardsPage'));
const JurusanPresetsPage = lazy(() => import('./pages/superadmin/JurusanPresetsPage'));
const WilayahPresetsPage = lazy(() => import('./pages/superadmin/WilayahPresetsPage'));
const ReportsPage = lazy(() => import('./pages/reports/ReportsPage'));
const CommunicationCenterPage = lazy(() => import('./pages/communication/CommunicationCenterPage'));
const SupportHelpdeskPage = lazy(() => import('./pages/support/SupportHelpdeskPage').then(m => ({ default: m.SupportHelpdeskPage })));
const DocumentCenterPage = lazy(() => import('./pages/documents/DocumentCenterPage'));
const DocumentActivityPage = lazy(() => import('./pages/documents/DocumentActivityPage'));
const MemberDocsPage = lazy(() => import('./pages/documents/MemberDocsPage'));
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'));
const SubscriptionList = lazy(() => import('./pages/notifications/SubscriptionList'));
const TrialEmailSequencePage = lazy(() => import('./pages/notifications/TrialEmailSequencePage'));
const WhatsAppHealthPage = lazy(() => import('./pages/notifications/WhatsAppHealthPage'));
const WhatsAppChatLogPage = lazy(() => import('./pages/notifications/WhatsAppChatLogPage'));
const WhatsAppOnboardingPage = lazy(() => import('./pages/notifications/WhatsAppOnboardingPage').then(m => ({ default: m.WhatsAppOnboardingPage })));
const AcademicTransitionPage = lazy(() => import('./pages/academic/transition/AcademicTransitionPage'));
const AcademicPlenoPage = lazy(() => import('./pages/academic/pleno/AcademicPlenoPage'));
const CetakBerkasPage = lazy(() => import('./pages/academic/CetakBerkasPage').then(m => ({ default: m.CetakBerkasPage })));
const CetakBerkasKurikulumPage = lazy(() => import('./pages/kurikulum/CetakBerkasKurikulumPage').then(m => ({ default: m.CetakBerkasKurikulumPage })));
const CetakBerkasKesiswaanPage = lazy(() => import('./pages/kesiswaan/CetakBerkasKesiswaanPage').then(m => ({ default: m.CetakBerkasKesiswaanPage })));
const CetakBerkasAbsensiPage = lazy(() => import('./pages/attendance/CetakBerkasAbsensiPage').then(m => ({ default: m.CetakBerkasAbsensiPage })));
const CetakBerkasBkPage = lazy(() => import('./pages/bpbk/CetakBerkasBkPage').then(m => ({ default: m.CetakBerkasBkPage })));
const CetakBerkasSarprasPage = lazy(() => import('./pages/sarpras/CetakBerkasSarprasPage').then(m => ({ default: m.CetakBerkasSarprasPage })));
const CetakBerkasHubinPage = lazy(() => import('./pages/hubin/CetakBerkasHubinPage').then(m => ({ default: m.CetakBerkasHubinPage })));
const BackupPage = lazy(() => import('./pages/academic/BackupPage'));
const StaffActivityLogPage = lazy(() => import('./pages/academic/StaffActivityLogPage'));
const PpdbMappingPage = lazy(() => import('./pages/academic/ppdb/PpdbMappingPage'));
const BukuIndukPage = lazy(() => import('./pages/academic/BukuIndukPage').then(m => ({ default: m.BukuIndukPage })));

// Named exports handled via lazy
const GuruPage = lazy(() => import('./pages/academic/GuruPage').then(module => ({ default: module.GuruPage })));
const SiswaPage = lazy(() => import('./pages/academic/SiswaPage'));
const RegistrasiSiswaPage = lazy(() => import('./pages/academic/RegistrasiSiswaPage'));
const DapodikIntegrationPage = lazy(() => import('./pages/academic/DapodikIntegrationPage'));
const KelasPage = lazy(() => import('./pages/academic/KelasPage').then(module => ({ default: module.KelasPage })));
const MapelPage = lazy(() => import('./pages/academic/MapelPage'));
const TahunPelajaranPage = lazy(() => import('./pages/academic/TahunPelajaranPage').then(module => ({ default: module.TahunPelajaranPage })));
const SemesterPage = lazy(() => import('./pages/academic/SemesterPage'));
const JurusanPage = lazy(() => import('./pages/academic/JurusanPage').then(module => ({ default: module.JurusanPage })));
const JenisKegiatanMasterPage = lazy(() => import('./pages/academic/JenisKegiatanMasterPage'));
const WaliKelasPage = lazy(() => import('./pages/kurikulum/WaliKelasPage'));
const GuruMapelPage = lazy(() => import('./pages/kurikulum/GuruMapelPage'));
const JadwalKontrakKbmPage = lazy(() => import('./pages/kurikulum/JadwalKontrakKbmPage'));
const StrukturOrganisasiPage = lazy(() => import('./pages/academic/struktur-organisasi/StrukturOrganisasiPage'));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage'));
const WhatsappSettingsPage = lazy(() => import('./pages/settings/WhatsappSettingsPage'));
const SystemUpdatePage = lazy(() => import('./pages/settings/SystemUpdatePage'));
const EasyTunnelPage = lazy(() => import('./pages/system/EasyTunnelPage'));
const ProfilePage = lazy(() => import('./pages/account/ProfilePage'));
const ComponentsDemo = lazy(() => import('./pages/ComponentsDemo'));
const MenuManagementPage = lazy(() => import('./pages/management/MenuManagementPage'));
const RoleManagementPage = lazy(() => import('./pages/management/RoleManagementPage'));
const WebSekolahCmsPage = lazy(() => import('./pages/management/WebSekolahCmsPage'));
const PlatformComplianceFollowUpPage = lazy(() => import('./pages/management/PlatformComplianceFollowUpPage'));
const DailyBriefingPage = lazy(() => import('./pages/reporting/DailyBriefingPage'));
// Removed GerbangRecordsPage import
// Removed SesiPage import
const GuruMonitoringPage = lazy(() => import('./pages/attendance/GuruMonitoringPage'));
const FaceTemplatePage = lazy(() => import('./pages/attendance/FaceTemplatePage'));
const DeviceManagementPage = lazy(() => import('./pages/attendance/DeviceManagementPage'));
const LogAksesGerbangPage = lazy(() => import('./pages/attendance/LogAksesGerbangPage').then(m => ({ default: m.LogAksesGerbangPage })));
const RekapBulananSiswaPage = lazy(() => import('./pages/attendance/rekap/RekapBulananSiswaPage'));

const RekapBulananKelasPage = lazy(() => import('./pages/attendance/rekap/RekapBulananKelasPage'));
const RekapHarianSiswaPage = lazy(() => import('./pages/attendance/rekap/RekapHarianSiswaPage'));
const RekapPage = lazy(() => import('./pages/attendance/rekap/RekapPage'));
const MyAttendancePage = lazy(() => import('./pages/attendance/MyAttendancePage').then(module => ({ default: module.MyAttendancePage })));
const RiwayatAjarPage = lazy(() => import('./pages/attendance/RiwayatAjarPage').then(module => ({ default: module.RiwayatAjarPage })));

// Cooperative Pages
const CoopDashboard = lazy(() => import('./pages/cooperative/Dashboard'));
const CoopMembers = lazy(() => import('./pages/cooperative/Members'));
const CoopSavings = lazy(() => import('./pages/cooperative/Savings'));
const CoopLoans = lazy(() => import('./pages/cooperative/Loans'));
const CoopLoanDetail = lazy(() => import('./pages/cooperative/LoanDetail'));
const CoopPOS = lazy(() => import('./pages/cooperative/POS'));
const CoopVouchers = lazy(() => import('./pages/cooperative/Vouchers'));
const CoopPPOB = lazy(() => import('./pages/cooperative/PPOB'));
const CoopReports = lazy(() => import('./pages/cooperative/Accounting'));
const CoopCashBank = lazy(() => import('./pages/cooperative/CashBankPage'));
const CoopChartOfAccounts = lazy(() => import('./pages/cooperative/ChartOfAccountsPage'));
const CoopSettings = lazy(() => import('./pages/cooperative/Settings'));
const CoopSHU = lazy(() => import('./pages/cooperative/SHU'));
const CoopProducts = lazy(() => import('./pages/cooperative/Products'));
const CoopInventoryReport = lazy(() => import('./pages/cooperative/LaporanInventori'));
const CoopSalesReport = lazy(() => import('./pages/cooperative/SalesReportPage'));
const CoopAnnouncements = lazy(() => import('./pages/cooperative/Announcements'));
const CoopTickets = lazy(() => import('./pages/cooperative/Tickets'));
const CoopTicketDetail = lazy(() => import('./pages/cooperative/TicketDetail'));
const CoopSuppliers = lazy(() => import('./pages/cooperative/Suppliers'));
const CoopAssets = lazy(() => import('./pages/cooperative/Assets'));
const CoopRatMeeting = lazy(() => import('./pages/cooperative/RatMeetingPage'));
const KurikulumDashboard = lazy(() => import('./pages/kurikulum/Dashboard'));
const CorrespondenceDashboard = lazy(() => import('./pages/correspondence/Dashboard'));
const EvaluasiKinerjaGuruPage = lazy(() => import('./pages/kurikulum/EvaluasiKinerjaGuruPage').then(m => ({ default: m.EvaluasiKinerjaGuruPage })));
const PerangkatAjarPage = lazy(() => import('./pages/kurikulum/PerangkatAjarPage'));
const AtpBuilderPage = lazy(() => import('./pages/kurikulum/AtpBuilderPage').then(m => ({ default: m.AtpBuilderPage })));
const AtpTemplatePage = lazy(() => import('./pages/kurikulum/AtpTemplatePage').then(m => ({ default: m.AtpTemplatePage })));
const InputNilaiPage = lazy(() => import('./pages/rapor/InputNilaiPage'));
const CetakRaporPage = lazy(() => import('./pages/rapor/CetakRaporPage'));
const RaporStagingPage = lazy(() => import('./pages/rapor/RaporStagingPage'));
const P5Page = lazy(() => import('./pages/rapor/P5Page'));
const NilaiEskulPage = lazy(() => import('./pages/rapor/NilaiEskulPage'));
const RaporPklPage = lazy(() => import('./pages/rapor/RaporPklPage'));
const RaporSettingsPage = lazy(() => import('./pages/rapor/RaporSettingsPage'));
const CbtBankSoalPage = lazy(() => import('./pages/cbt/CbtBankSoalPage'));
const CbtJadwalPage = lazy(() => import('./pages/cbt/CbtJadwalPage'));
const CbtSesiPage = lazy(() => import('./pages/cbt/CbtSesiPage'));
const CbtExamRoomPage = lazy(() => import('./pages/cbt/CbtExamRoomPage'));
const TrackingSiswaPage = lazy(() => import('./pages/attendance/TrackingSiswaPage'));
const JadwalKegiatanPage = lazy(() => import('./pages/attendance/JadwalKegiatanPage'));
const JadwalPembinaUpacaraPage = lazy(() => import('./pages/attendance/JadwalPembinaUpacaraPage'));
const AnggotaKegiatanEskulPage = lazy(() => import('./pages/attendance/AnggotaKegiatanEskulPage'));
const PetugasPage = lazy(() => import('./pages/attendance/PetugasPage'));
const AttendanceSettingsPage = lazy(() => import('./pages/attendance/AttendanceSettingsPage'));
const AttendanceDashboardPage = lazy(() => import('./pages/attendance/AttendanceDashboardPage'));
const AttendanceStagingPage = lazy(() => import('./pages/attendance/AttendanceStagingPage'));
// Removed KegiatanPage and ManualPage per deprecation request
const StudentCardPage = lazy(() => import('./pages/academic/StudentCardPage'));
const HomePage = lazy(() => import('./pages/public/HomePage'));
const EcosystemWorkflowShowcase = lazy(() => import('./pages/public/EcosystemWorkflowShowcase'));
const PricingPage = lazy(() => import('./pages/public/PricingPage'));
const LearnMorePage = lazy(() => import('./pages/public/LearnMorePage'));
const AboutUsPage = lazy(() => import('./pages/public/AboutUsPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/public/PrivacyPolicyPage'));
const TermsOfServicePage = lazy(() => import('./pages/public/TermsOfServicePage'));
const DataProcessingAgreementPage = lazy(() => import('./pages/public/DataProcessingAgreementPage'));
const ServicesCatalogPage = lazy(() => import('./pages/public/ServicesCatalogPage'));
const ServiceDetailPage = lazy(() => import('./pages/public/ServiceDetailPage'));
const SuratKeluarQuickApprovePage = lazy(() => import('./pages/public/SuratKeluarQuickApprovePage'));
const SuratKeluarPublicViewPage = lazy(() => import('./pages/public/SuratKeluarPublicViewPage'));
const EmailVerificationStatusPage = lazy(() => import('./pages/public/EmailVerificationStatusPage'));
const PublicSosialisasiPresensiPage = lazy(() => import('./pages/public/PublicSosialisasiPresensiPage'));
const SubdomainRedirect = lazy(() => import('./pages/auth/SubdomainRedirect'));

const PelanggaranPage = lazy(() => import('./pages/kesiswaan/PelanggaranPage'));
const JenisPelanggaranPage = lazy(() => import('./pages/kesiswaan/JenisPelanggaranPage'));
const MonitoringKesiswaanPage = lazy(() => import('./pages/kesiswaan/MonitoringKesiswaanPage'));
const ProgramKetarunaanPage = lazy(() => import('./pages/kesiswaan/ProgramKetarunaanPage'));
const PembiasaanDhuhaPage = lazy(() => import('./pages/kesiswaan/PembiasaanDhuhaPage'));


const SuratMasukPage = lazy(() => import('./pages/correspondence/SuratMasukPage'));
const SuratKeluarPage = lazy(() => import('./pages/correspondence/SuratKeluarPage'));
const SuratKeteranganPage = lazy(() => import('./pages/correspondence/SuratKeteranganPage'));
const MutasiSiswaPage = lazy(() => import('./pages/correspondence/MutasiSiswaPage'));
const BastIjazahPage = lazy(() => import('./pages/correspondence/BastIjazahPage'));
const DknPage = lazy(() => import('./pages/correspondence/DknPage'));
const BukuAgendaTemplatePage = lazy(() => import('./pages/correspondence/BukuAgendaTemplatePage'));
const PiketPage = lazy(() => import('./pages/kesiswaan/PiketPage'));
const PiketSecurityStandalonePage = lazy(() => import('./pages/kesiswaan/PiketSecurityStandalonePage'));
const PrestasiPage = lazy(() => import('./pages/kesiswaan/PrestasiPage'));
const KesiswaanSettingsPage = lazy(() => import('./pages/kesiswaan/SettingsPage'));
const BpbkWorkspacePage = lazy(() => import('./pages/bpbk/BpbkWorkspacePage'));
const BpbkBkDashboardPage = lazy(() => import('./pages/bpbk/DashboardPage'));
const BpbkSiswaPage = lazy(() => import('./pages/bpbk/SiswaKasusPage'));
const BpbkCasesPage = lazy(() => import('./pages/bpbk/CasesPage'));
const BpbkKonselingPage = lazy(() => import('./pages/bpbk/KonselingPage'));
const BpbkPemanggilanPage = lazy(() => import('./pages/bpbk/PemanggilanPage'));
const BpbkHomeVisitPage = lazy(() => import('./pages/bpbk/HomeVisitPage'));
const BpbkAsesmenPage = lazy(() => import('./pages/bpbk/AsesmenPage'));
const BpbkSnbpEligiblePage = lazy(() => import('./pages/bpbk/SnbpEligiblePage'));
const BpbkRujukanPage = lazy(() => import('./pages/bpbk/RujukanPage'));
const BpbkReportsPage = lazy(() => import('./pages/bpbk/ReportsPage'));
const BpbkAuditPage = lazy(() => import('./pages/bpbk/AuditPage'));
const SupervisiPage = lazy(() => import('./pages/kurikulum/SupervisiPage'));
const StrukturKurikulumPage = lazy(() => import('./pages/kurikulum/StrukturKurikulumPage'));
const MasterStrukturPage = lazy(() => import('./pages/kurikulum/MasterStrukturPage'));
const JadwalPelajaranPage = lazy(() => import('./pages/kurikulum/JadwalPelajaranPage'));
const JadwalDelegasiPage = lazy(() => import('./pages/kurikulum/JadwalDelegasiPage'));
const JadwalPiketGuruPage = lazy(() => import('./pages/kurikulum/JadwalPiketGuruPage'));
const KalenderAkademikPage = lazy(() => import('./pages/kurikulum/KalenderAkademikPage'));
const JamKBMPage = lazy(() => import('./pages/kurikulum/JamKBMPage'));
const RekapKBMPage = lazy(() => import('./pages/kurikulum/RekapKBMPage'));
const KospBuilderPage = lazy(() => import('./pages/kurikulum/KospBuilderPage'));
const SarprasInventoryPage = lazy(() => import('./pages/sarpras/SarprasInventoryPage'));
const SarprasLoansPage = lazy(() => import('./pages/sarpras/SarprasLoansPage'));
const SarprasMaintenancePage = lazy(() => import('./pages/sarpras/SarprasMaintenancePage'));
const SarprasDashboard = lazy(() => import('./pages/sarpras/SarprasDashboard'));
const SarprasCatalogPage = lazy(() => import('./pages/sarpras/SarprasCatalogPage').then(m => ({ default: m.SarprasCatalogPage })));




// Error Pages
const ForbiddenPage = lazy(() => import('./pages/error/ForbiddenPage'));
const NotFoundPage = lazy(() => import('./pages/error/NotFoundPage'));
const ServerErrorPage = lazy(() => import('./pages/error/ServerErrorPage'));

// Hubin Module
const HubinWorkspacePage = lazy(() => import('./pages/hubin/HubinWorkspacePage'));
const HubinDashboardPage = lazy(() => import('./pages/hubin/HubinDashboardPage'));
const MitraIndustriPage = lazy(() => import('./pages/hubin/MitraIndustriPage'));
const PenempatanPklPage = lazy(() => import('./pages/hubin/PenempatanPklPage'));
const AbsensiPklPage = lazy(() => import('./pages/hubin/AbsensiPklPage'));
const MonitoringPklPage = lazy(() => import('./pages/hubin/MonitoringPklPage'));
const BkkPage = lazy(() => import('./pages/hubin/BkkPage'));
const TracerStudyPage = lazy(() => import('./pages/hubin/TracerStudyPage'));
const TefaPage = lazy(() => import('./pages/hubin/TefaPage'));
const InputNilaiPklPage = lazy(() => import('./pages/hubin/InputNilaiPklPage'));
const HubinSettingsPage = lazy(() => import('./pages/hubin/HubinSettingsPage'));

// Parent App Pages
const ParentApp = lazy(() => import('./apps/parent/App'));



// queryClient now imported from ./lib/queryClient

const CbtRealtimeSyncBridge: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  useCbtRealtimeSync(enabled);
  return null;
};

function App() {
  const { isAuthenticated, user, hasCompletedOnboarding, loadUser, isLoading } = useAuthStore();
  const deployScenario = import.meta.env.VITE_DEPLOY_SCENARIO || 'saas-local';
  const isSaas = deployScenario === 'saas-public' || deployScenario === 'saas-local' || deployScenario === 'saas';
  const shouldOnboard = false; // Disabled per user request
  const isImpersonating = !!localStorage.getItem('support_auth_state');
  const isDemoMode = typeof window !== 'undefined' && (
    sessionStorage.getItem('is_demo_session') === 'true' ||
    window.location.hostname.toLowerCase().includes('demo') ||
    String(import.meta.env.VITE_DEMO_MODE || '').toLowerCase() === 'true'
  );

  // Prevent Mobile Status Bar from overlapping web content in Capacitor & Initialize OTA Live Updates
  useEffect(() => {
    if (isCapacitorApp() || (typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform?.())) {
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#ffffff' }).catch(() => {});

      // Inisialisasi OTA Live Updates (Capgo) ke VPS Dedicated
      try {
        initOtaUpdateLifecycle();
      } catch (otaErr) {
        console.warn('[OTA] Inisialisasi lifecycle dilewati:', otaErr);
      }
    }
  }, []);

  // Inisialisasi Capacitor Push Notification (FCM) otomatis setelah user terautentikasi
  useEffect(() => {
    if (isAuthenticated && user?.id) {
      initMobilePushNotifications(user.id).catch(() => {});
    }
  }, [isAuthenticated, user?.id]);

  // ⚡ Non-blocking Idle Route Preloader (Runs ONLY when browser is idle to prevent mobile CPU throttling & TBT spike)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const idleCallback = (window as any).requestIdleCallback || ((cb: () => void) => setTimeout(cb, 3500));
    const handle = idleCallback(() => {
      const path = window.location.pathname;
      if (path === '/' || path === '/dashboard' || path.startsWith('/dashboard/')) {
        import('./components/dashboard/roles/UnifiedStaffDashboard').catch(() => {});
      }
    });
    return () => {
      if ((window as any).cancelIdleCallback && typeof handle === 'number') {
        (window as any).cancelIdleCallback(handle);
      }
    };
  }, []);

  // Intercept quick_login_token & support_token query param for Quick Login from WhatsApp / Licensing Server
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const quickToken = urlParams.get('quick_login_token') || urlParams.get('quick_token');
    const supportToken = urlParams.get('support_token');
    const activeToken = quickToken || supportToken;

    if (activeToken) {
      if (supportToken) {
        // Back up existing session for Support Impersonation Mode
        const currentStorage = localStorage.getItem('auth-storage');
        if (currentStorage && !localStorage.getItem('support_auth_state')) {
          localStorage.setItem('support_auth_state', currentStorage);
        }
      }

      // Decode JWT to extract tenant_id immediately
      let jwtTenantId = '';
      try {
        const payload = JSON.parse(atob(activeToken.split('.')[1]));
        jwtTenantId = payload?.tenantId ?? payload?.tenant_id ?? '';
      } catch (e) {
        console.error('Failed to decode quick login token payload:', e);
      }
      
      // Set token and tenant_id into local storage synchronously
      localStorage.setItem('access_token', activeToken);
      if (jwtTenantId) {
        localStorage.setItem('tenant_id', jwtTenantId);
      }

      // Synchronize Zustand authStore state immediately
      useAuthStore.setState({
        token: activeToken,
        tenantId: jwtTenantId || null,
        isAuthenticated: true,
      });

      // Clear previous query cache so all page components refetch fresh with new token
      queryClient.clear();
      
      // Clear query parameters from URL cleanly
      const newUrl = window.location.pathname;
      window.history.replaceState({}, document.title, newUrl);
      
      // Force load user profile into Zustand auth state
      loadUser().then(() => {
        if (quickToken) {
          toast.success('Quick Login WhatsApp berhasil! Selamat datang di Absenta.');
        } else {
          toast.success('Bypass login berhasil! Masuk ke Mode Asisten.');
        }
      }).catch(console.error);
    }
  }, [loadUser]);

  const handleExitImpersonate = () => {
    const supportStateRaw = localStorage.getItem('support_auth_state');
    if (supportStateRaw) {
      // 1. Pulihkan auth-storage
      localStorage.setItem('auth-storage', supportStateRaw);
      
      // 2. Parse dan pulihkan state ke Zustand
      const supportState = JSON.parse(supportStateRaw);
      const stateData = supportState.state;
      
      localStorage.setItem('access_token', stateData.token || '');
      localStorage.setItem('refresh_token', stateData.refreshToken || '');
      if (stateData.user?.tenant_id) {
        localStorage.setItem('tenant_id', stateData.user.tenant_id);
      } else {
        localStorage.removeItem('tenant_id');
      }
      
      useAuthStore.setState({
        user: stateData.user,
        isAuthenticated: stateData.isAuthenticated,
        token: stateData.token,
        tenantId: stateData.tenantId,
        tenantMode: stateData.tenantMode,
        subscription: stateData.subscription,
        hasCompletedOnboarding: stateData.hasCompletedOnboarding
      });
      
      // 3. Hapus support_auth_state penanda mode asisten
      localStorage.removeItem('support_auth_state');
      
      // 4. Toast & Redirect kembali ke daftar tenant
      toast.success('Kembali ke Sesi Support Utama!');
      setTimeout(() => {
        window.location.href = '/tenants';
      }, 800);
    }
  };

  useEffect(() => {
    LogService.info('App initialized');

    // Final Auth Rehydration Fix:
    // Ensure we always rehydrate the user from the backend on bootstrap
    // to get the latest capabilities, regardless of localStorage cache.
    // This makes the Backend the Source of Truth.
    const token = localStorage.getItem('access_token');
    if (token) {
      loadUser().catch(console.error);
    }
  }, [loadUser]);

  useEffect(() => {
    if (isAuthenticated) {
      queryClient.prefetchQuery({
        queryKey: ['system-config', 'active'],
        queryFn: loadActiveSystemConfig,
        staleTime: 10 * 60 * 1000,
      }).catch((err) => {
        console.warn('Failed to load active system config', err);
      });
    }
  }, [isAuthenticated]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ConfirmProvider>
          <SocketProvider>
            <CbtRealtimeSyncBridge enabled={isAuthenticated} />
            <BrowserRouter>
              <EcosystemProvider as={React.Fragment}>
              {isImpersonating && (
                <div className="fixed top-0 left-0 right-0 z-[9999] bg-gradient-to-r from-sky-600 via-blue-700 to-sky-600 text-white text-center py-2.5 px-4 shadow-lg flex items-center justify-between transition-all duration-300">
                  <div className="flex items-center space-x-2 mx-auto md:mx-0">
                    <span className="flex h-2.5 w-2.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                    </span>
                    <span className="text-[11px] md:text-xs font-bold tracking-wide">
                      MODE ASISTEN AKTIF: Anda sedang mengasistensi dashboard <span className="underline decoration-wavy decoration-emerald-400 font-black">{(user as any)?.tenant?.name || 'Sekolah Target'}</span> ({user?.email})
                    </span>
                  </div>
                  <button
                    onClick={handleExitImpersonate}
                    className="mt-2 md:mt-0 text-[10px] md:text-xs font-black uppercase tracking-wider bg-white text-blue-700 hover:bg-slate-100 px-3.5 py-1.5 rounded-full shadow-md hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                  >
                    Kembali ke Panel Support
                  </button>
                </div>
              )}
              <Toaster 
                position="top-center"
                reverseOrder={false}
                gutter={8}
                containerStyle={{ zIndex: 999999 }}
                toastOptions={{
                  duration: 3000,
                  style: {
                    borderRadius: '20px',
                    background: '#fff',
                    color: '#333',
                    boxShadow: '0 20px 40px -10px rgba(0,0,0,0.1), 0 10px 20px -5px rgba(0,0,0,0.05)',
                    padding: '16px 24px',
                    fontSize: '14px',
                    fontWeight: '700',
                    maxWidth: '450px',
                    border: '1px solid rgba(0,0,0,0.05)'
                  },
                  success: {
                    style: {
                      background: '#10B981',
                      color: '#fff',
                      boxShadow: '0 20px 25px -5px rgba(16, 185, 129, 0.2)',
                    },
                    iconTheme: {
                      primary: '#fff',
                      secondary: '#10B981',
                    },
                  },
                  error: {
                    className: 'premium-toast-error',
                    style: {
                      background: '#EF4444',
                      color: '#fff',
                      boxShadow: '0 20px 25px -5px rgba(239, 68, 68, 0.2)',
                    },
                    iconTheme: {
                      primary: '#fff',
                      secondary: '#EF4444',
                    },
                  },
                }}
              />
              <ScrollToTop />
              <GlobalOtaUpdateModal />

            {isLoading && isAuthenticated ? (
              <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                <div className="flex flex-col items-center gap-4">
                  <div className="w-12 h-12 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin"></div>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">Menghubungkan Sesi...</p>
                </div>
              </div>
            ) : (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-10 h-10 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin" />
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Memuat Halaman...</p>
                    </div>
                  </div>
                }
              >
              <Routes>
                {/* Public routes */}
                <Route path="/home" element={<HomePage />} />
                <Route path="/ecosystem" element={<EcosystemWorkflowShowcase />} />
                <Route path="/showcase/ecosystem" element={<EcosystemWorkflowShowcase />} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/learn-more" element={<LearnMorePage />} />
                <Route path="/about" element={<AboutUsPage />} />
                <Route path="/privacy" element={<PrivacyPolicyPage />} />
                <Route path="/terms" element={<TermsOfServicePage />} />
                <Route path="/dpa" element={<DataProcessingAgreementPage />} />
                <Route path="/register-tenant" element={<RegisterTenant />} />
                <Route path="/check-email" element={<CheckEmail />} />
                <Route path="/reset-password" element={<ResetPasswordConfirmPage />} />
                <Route path="/subdomain-redirect" element={<SubdomainRedirect />} />
                <Route path="/services/:slug" element={<ServiceDetailPage />} />
                <Route path="/surat-keluar/quick-approve/:token" element={<SuratKeluarQuickApprovePage />} />
                <Route path="/surat-keluar/public-view/:token" element={<SuratKeluarPublicViewPage />} />
                <Route path="/verify-email/status" element={<EmailVerificationStatusPage />} />
                <Route path="/verify-email/status/:token" element={<EmailVerificationStatusPage />} />
                <Route path="/portal/sosialisasi-presensi" element={<PublicSosialisasiPresensiPage />} />
                <Route path="/sosialisasi/presensi" element={<PublicSosialisasiPresensiPage />} />
                
                {/* Public School Web Portal (Multi-Tenant & Multi-Jenjang) */}
                <Route path="/portal" element={<PublicPortalPage />} />
                <Route path="/portal/:tenantSlug" element={<PublicPortalPage />} />
                <Route path="/portal/:tenantSlug/saran" element={<PublicKotakSaranPage />} />
                <Route path="/portal/:tenantSlug/saran/:boxSlug" element={<PublicKotakSaranPage />} />
                <Route path="/p/:tenantSlug/saran" element={<PublicKotakSaranPage />} />
                <Route path="/p/:tenantSlug/saran/:boxSlug" element={<PublicKotakSaranPage />} />
                <Route path="/saran-publik" element={<PublicKotakSaranPage />} />
                <Route path="/saran-publik/:boxSlug" element={<PublicKotakSaranPage />} />
                <Route path="/visitasi-pkks/:token" element={<PublicPkksVisitasiPage />} />
                <Route path="/public/pkks/:token" element={<PublicPkksVisitasiPage />} />
                <Route path="/berita/:articleSlug" element={<PublicArticleDetailPage />} />
                <Route path="/portal/:tenantSlug/berita/:articleSlug" element={<PublicArticleDetailPage />} />
                <Route path="/jurusan/:jurusanKey" element={<PublicJurusanDetailPage />} />
                <Route path="/portal/:tenantSlug/jurusan/:jurusanKey" element={<PublicJurusanDetailPage />} />
                <Route path="/eskul/:eskulKey" element={<PublicEskulShowcasePage />} />
                <Route path="/portal/:tenantSlug/eskul/:eskulKey" element={<PublicEskulShowcasePage />} />
                <Route path="/portal/:tenantSlug/program/kaih" element={<PublicKaihPage />} />
                <Route path="/portal/:tenantSlug/program/ketarunaan" element={<PublicKetarunaanPage />} />
                <Route path="/portal/:tenantSlug/program/ekologi" element={<PublicEkologiPage />} />
                <Route path="/portal/:tenantSlug/program/eskul" element={<PublicEskulGlobalPage />} />
                <Route path="/portal/:tenantSlug/program/eskul/:eskulSlug" element={<PublicEskulDetailPage />} />
                <Route path="/program/kaih" element={<PublicKaihPage />} />
                <Route path="/program/ketarunaan" element={<PublicKetarunaanPage />} />
                <Route path="/program/ekologi" element={<PublicEkologiPage />} />
                <Route path="/program/eskul" element={<PublicEskulGlobalPage />} />
                <Route path="/program/eskul/:eskulSlug" element={<PublicEskulDetailPage />} />
                <Route path="/p" element={<PublicPortalPage />} />
                <Route path="/p/:tenantSlug" element={<PublicPortalPage />} />
                <Route path="/denah-rapor" element={<PublicDenahRaporPage />} />
                <Route path="/denah-rapor/:tenantSlug" element={<PublicDenahRaporPage />} />
                <Route path="/p/:tenantSlug/berita/:articleSlug" element={<PublicArticleDetailPage />} />
                <Route path="/p/:tenantSlug/jurusan/:jurusanKey" element={<PublicJurusanDetailPage />} />
                <Route path="/p/:tenantSlug/eskul/:eskulKey" element={<PublicEskulShowcasePage />} />
                <Route path="/p/:tenantSlug/program/kaih" element={<PublicKaihPage />} />
                <Route path="/p/:tenantSlug/program/ketarunaan" element={<PublicKetarunaanPage />} />
                <Route path="/p/:tenantSlug/program/ekologi" element={<PublicEkologiPage />} />
                <Route path="/p/:tenantSlug/program/eskul" element={<PublicEskulGlobalPage />} />
                <Route path="/p/:tenantSlug/program/eskul/:eskulSlug" element={<PublicEskulDetailPage />} />

                {/* Public CBT Matrix Kesiapan Bank Soal (Shareable to WhatsApp) */}
                <Route path="/cbt/public-matrix" element={<CbtPublicMatrixPage />} />
                <Route path="/cbt/public-matrix/:tenantSlug" element={<CbtPublicMatrixPage />} />
                <Route path="/cbt/matriks-publik" element={<CbtPublicMatrixPage />} />
                <Route path="/cbt/matriks-publik/:tenantSlug" element={<CbtPublicMatrixPage />} />

                {/* Public Papan Pantau Progres Input Nilai Rapor (Tokenized, tanpa login) */}
                <Route path="/public/rapor-progres/:token" element={<PublicRaporProgressPage />} />
                <Route path="/expo/:tenantSlug/:jurusanKey" element={<PublicExpoStandPage />} />
                <Route path="/expo/:jurusanKey" element={<PublicExpoStandPage />} />
                
                {/* Error Routes */}
                <Route path="/403" element={<ForbiddenPage />} />
                <Route path="/404" element={<NotFoundPage />} />
                <Route path="/500" element={<ServerErrorPage />} />

                {/* Parent App Mount (BYPASS AUTH GUARD) */}
                <Route path="/parent-app/*" element={<ParentApp />} />

                {/* Legacy Parent App Redirect - DISABLED to fix route mount */}
                {/* <Route path="/parent-app/*" element={<Navigate to="/parent" replace />} /> */}
                <Route path="/parent/*" element={<Navigate to="/parent-app" replace />} />
                

                <Route path="/login" element={
                  !isAuthenticated ? (
                    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900"><Loader /></div>}>
                      <AuthLayout />
                    </Suspense>
                  ) : <Navigate to={'/'} replace />
                }>
                  <Route index element={
                    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900"><Loader /></div>}>
                      <LoginPage />
                    </Suspense>
                  } />
                  {/* Registrasi user biasa dinonaktifkan. Gunakan /register-tenant di rute publik */}
                  <Route path="forgot-password" element={<ForgotPasswordPage />} />
                </Route>

                {/* CBT Fullscreen Secure Exam Room (Isolated from MainLayout) */}
                <Route path="/cbt/ruang-ujian" element={
                  <ProtectedRoute requiredRoles={['SISWA', 'ADMIN', 'SUPERADMIN', 'GURU']} requiredCapability="cbt.exam.take">
                    <CbtExamRoomPage />
                  </ProtectedRoute>
                } />

                {/* Protected routes */}
                <Route path="/" element={
                  isAuthenticated ? <MainLayout /> : <UnauthedGate />
                }>
                  <Route element={<ProtectedRoute />}>
                    <Route index element={<Navigate to={'/dashboard'} replace />} />
                    <Route path="/onboarding" element={<OnboardingDashboard />} />
                    <Route path="/kotak-saran" element={<KotakSaranPage />} />
                    <Route path="/pkks" element={<PkksPortfolioPage />} />
                    <Route path="/perencanaan-sekolah" element={<PerencanaanSekolahPage />} />
                    <Route path="/dashboard" element={
                      <RoleSwitch
                        superadmin={<Navigate to="/tenants" replace />}
                        admin={<UnifiedStaffDashboardPage />}
                        guru={<UnifiedStaffDashboardPage />}
                        siswa={<SiswaDashboard />}
                        fallback={<DashboardOverview />}
                      />
                    } />
                    <Route path="/suspended" element={<SuspendedPage />} />
                    <Route path="/cancelled" element={<CancelledPage />} />
                    
                    {/* Academic Routes */}
                    <Route path="/academic" element={<Navigate to="/dashboard?tab=admin" replace />} />
                    <Route path="/academic/guru" element={
                      <ProtectedRoute requiredCapability="academic.teachers.view.list">
                        <GuruPage />
                      </ProtectedRoute>
                    } />

                    <Route path="/academic/siswa" element={
                      <ProtectedRoute requiredCapability="academic.students.view.list">
                        <SiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/registrasi-siswa" element={
                      <ProtectedRoute requiredCapability="academic.students.view.list">
                        <RegistrasiSiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/siswa-akademik" element={
                      <ProtectedRoute requiredCapability="academic.students.view.list">
                        <RegistrasiSiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/ppdb-mapping" element={
                      <ProtectedRoute requiredCapability="academic.students.update">
                        <PpdbMappingPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/kelas" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <KelasPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/mapel" element={
                      <ProtectedRoute requiredCapability="academic.subjects.view.list">
                        <MapelPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/tahun-pelajaran" element={
                      <ProtectedRoute requiredCapability="academic.years.view.list">
                        <TahunPelajaranPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/semester" element={
                      <ProtectedRoute requiredCapability="academic.semesters.view.list">
                        <SemesterPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/jurusan" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <JurusanPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/jenis-kegiatan" element={
                      <ProtectedRoute requiredCapability="academic.subjects.manage">
                        <JenisKegiatanMasterPage />
                      </ProtectedRoute>
                    } />

                    <Route path="/academic/transition" element={
                      <ProtectedRoute requiredCapability="academic.promotions.manage">
                        <AcademicTransitionPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/pleno" element={
                      <ProtectedRoute requiredCapability="academic.pleno.view">
                        <AcademicPlenoPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/rapat-kenaikan-kelas" element={<Navigate to="/academic/pleno" replace />} />
                    <Route path="/academic/cetak-berkas" element={
                      <ProtectedRoute requiredCapability="academic.years.view.list">
                        <CetakBerkasPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/prep-checklist" element={<Navigate to="/academic/cetak-berkas" replace />} />
                    {/* Alias for menu item 'Kenaikan Kelas' */}
                    <Route path="/academic/kenaikan-kelas" element={<Navigate to="/academic/transition" replace />} />
                    <Route path="/academic/siswa-cards" element={
                      <ProtectedRoute requiredCapability="academic.student.card.view.config">
                        <StudentCardPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/struktur-organisasi" element={
                      <ProtectedRoute requiredCapability={['academic.structures.view.tree', 'academic.structures.view.list']}>
                        <StrukturOrganisasiPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/backup" element={<Navigate to="/settings/backup" replace />} />
                    <Route path="/backup" element={<Navigate to="/settings/backup" replace />} />
                    <Route path="/academic/buku-induk" element={
                      <ProtectedRoute requiredCapability="academic.students.view.list">
                        <BukuIndukPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/dapodik" element={
                      <ProtectedRoute requiredCapability="academic.dapodik.view">
                        <DapodikIntegrationPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/staff-logs" element={
                      <ProtectedRoute requiredCapability="core.sekolah.view.profile">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <StaffActivityLogPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />

                    {/* Kesiswaan Routes */}
                    <Route path="/kesiswaan/pelanggaran" element={
                      <ProtectedRoute requiredCapability="affairs.violations.view.list">
                        <PelanggaranPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/jenis-pelanggaran" element={
                      <ProtectedRoute requiredCapability="affairs.violation.types.view.list">
                        <JenisPelanggaranPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/prestasi" element={
                      <ProtectedRoute requiredCapability="affairs.achievements.view.list">
                        <PrestasiPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/settings" element={
                      <ProtectedRoute requiredCapability="affairs.violation.types.view.list">
                        <KesiswaanSettingsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/cetak-berkas" element={
                      <ProtectedRoute requiredCapability="affairs.violations.view.list">
                        <CetakBerkasKesiswaanPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/program-ketarunaan" element={
                      <ProtectedRoute requiredCapability="attendance.sessions.view.list">
                        <ProgramKetarunaanPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/program-dhuha" element={
                      <ProtectedRoute requiredCapability="attendance.sessions.view.list">
                        <PembiasaanDhuhaPage />
                      </ProtectedRoute>
                    } />

                    {/* Correspondence Routes */}
                    <Route path="/correspondence/dashboard" element={
                      <ProtectedRoute requiredCapability="correspondence.inbox.view">
                        <CorrespondenceDashboard />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/surat-masuk" element={
                      <ProtectedRoute requiredCapability="correspondence.inbox.view">
                        <SuratMasukPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/surat-keluar" element={
                      <ProtectedRoute requiredCapability="correspondence.outbox.view">
                        <SuratKeluarPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/surat-keterangan" element={
                      <ProtectedRoute requiredCapability={['correspondence.outbox.view', 'academic.students.view.list']}>
                        <SuratKeteranganPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/mutasi" element={
                      <ProtectedRoute requiredCapability={['academic.transitions.manage', 'academic.students.view.list', 'correspondence.outbox.view']}>
                        <MutasiSiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/bast-ijazah" element={
                      <ProtectedRoute requiredCapability={['academic.transitions.manage', 'academic.students.view.list', 'correspondence.outbox.view']}>
                        <BastIjazahPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/dkn" element={
                      <ProtectedRoute requiredCapability={['academic.transitions.manage', 'academic.students.view.list', 'correspondence.outbox.view']}>
                        <DknPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/templates" element={
                      <ProtectedRoute requiredCapability="correspondence.inbox.view">
                        <BukuAgendaTemplatePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/correspondence/buku-agenda" element={
                      <ProtectedRoute requiredCapability="correspondence.inbox.view">
                        <BukuAgendaTemplatePage />
                      </ProtectedRoute>
                    } />

                    <Route path="/bpbk" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkWorkspacePage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/dashboard" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkBkDashboardPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/siswa" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkSiswaPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/siswa/:siswaId" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkSiswaPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/cases" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkCasesPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/konseling" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkKonselingPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/pemanggilan" element={
                      <ProtectedRoute requiredCapability="bk.summons.manage">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkPemanggilanPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/homevisit" element={
                      <ProtectedRoute requiredCapability="bk.homevisit.manage">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkHomeVisitPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/asesmen" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkAsesmenPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/snbp-eligible" element={
                      <ProtectedRoute requiredCapability="bk.snbp.view">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkSnbpEligiblePage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/rujukan" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkRujukanPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/reports" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkReportsPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/audit" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BpbkAuditPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/bpbk/cetak-berkas" element={
                      <ProtectedRoute requiredCapability="bk.cases.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <CetakBerkasBkPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />

                    {/* Hubin Module */}
                    <Route path="/hubin" element={
                      <ProtectedRoute requiredCapability={['dashboard.view.hubin', 'hubin.partners.manage', 'hubin.guidance.manage', 'hubin.pkl.view.list', 'hubin.self.pkl', 'hubin.self.logbook', 'hubin.self.tracer', 'hubin.self.bkk', 'hubin.bkk.manage', 'hubin.lamaran.manage', 'hubin.tracer.view', 'hubin.mou.view.list', 'hubin.tefa.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <HubinWorkspacePage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/dashboard" element={
                      <ProtectedRoute requiredCapability={['dashboard.view.hubin', 'hubin.guidance.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <HubinDashboardPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/mitra" element={
                      <ProtectedRoute requiredCapability={['hubin.partners.manage', 'hubin.mou.view.list']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <MitraIndustriPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/penempatan" element={
                      <ProtectedRoute requiredCapability={['hubin.pkl.manage', 'hubin.pkl.view.list', 'hubin.guidance.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <PenempatanPklPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/nilai-pkl" element={
                      <ProtectedRoute requiredCapability={['hubin.pkl.manage', 'hubin.guidance.manage', 'hubin.pkl.view.list']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <InputNilaiPklPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/absensi" element={
                      <ProtectedRoute requiredCapability={['hubin.pkl.view.list', 'hubin.absensi.view.history', 'hubin.self.pkl', 'hubin.self.logbook']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <AbsensiPklPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/monitoring" element={
                      <ProtectedRoute requiredCapability={['hubin.pkl.view.list', 'hubin.logbook.manage', 'hubin.guidance.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <MonitoringPklPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/bkk" element={
                      <ProtectedRoute requiredCapability={['hubin.self.bkk', 'hubin.bkk.manage', 'hubin.lamaran.manage', 'hubin.partners.manage', 'hubin.pkl.view.list']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <BkkPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/tracer" element={
                      <ProtectedRoute requiredCapability={['hubin.self.tracer', 'hubin.tracer.view', 'hubin.partners.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <TracerStudyPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/tefa" element={
                      <ProtectedRoute requiredCapability="hubin.tefa.manage">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <TefaPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/cetak-berkas" element={
                      <ProtectedRoute requiredCapability={['hubin.pkl.view.list', 'hubin.guidance.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <CetakBerkasHubinPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/hubin/settings" element={
                      <ProtectedRoute requiredCapability={['hubin.partners.manage', 'hubin.pkl.manage', 'hubin.guidance.manage']}>
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <HubinSettingsPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    {/* HUBIN Backward Compatibility Aliases */}
                    <Route path="/hubin/nilai" element={<Navigate to="/hubin/nilai-pkl" replace />} />
                    <Route path="/hubin/pengaturan" element={<Navigate to="/hubin/settings" replace />} />

                    {/* Kurikulum Module */}

                    {/* Kurikulum Routes */}
                    <Route path="/kurikulum/dashboard" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <KurikulumDashboard />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/supervisi" element={
                      <ProtectedRoute requiredCapability="curriculum.supervision.view.report">
                        <SupervisiPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/struktur" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <StrukturKurikulumPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/plotting" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <MasterStrukturPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/kosp-builder" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <KospBuilderPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/atp" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <AtpBuilderPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/atp-templates" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <AtpTemplatePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/jadwal-piket" element={
                      <ProtectedRoute requiredCapability="academic.schedules.view.list">
                        <JadwalPiketGuruPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/jam-kbm" element={
                      <ProtectedRoute requiredCapability="academic.schedules.view.list">
                        <JamKBMPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/kalender" element={
                      <ProtectedRoute requiredCapability="academic.years.view.list">
                        <KalenderAkademikPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/rekap-kbm" element={
                      <ProtectedRoute requiredCapability="academic.teaching.rekap">
                        <RekapKBMPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/cetak-berkas" element={
                      <ProtectedRoute requiredCapability="academic.structures.view.list">
                        <CetakBerkasKurikulumPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/perangkat" element={
                      <ProtectedRoute requiredCapability="academic.teaching.view">
                        <PerangkatAjarPage />
                    </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/perangkat-ajar" element={
                      <ProtectedRoute requiredCapability="academic.teaching.view">
                        <PerangkatAjarPage />
                    </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/guru-mapel" element={
                      <ProtectedRoute requiredCapability="academic.teaching.view">
                        <GuruMapelPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/jadwal-kontrak-kbm" element={
                      <ProtectedRoute requiredCapability="academic.teaching.view">
                        <JadwalKontrakKbmPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/wali-kelas" element={
                      <ProtectedRoute requiredCapability={['academic.homeroom.manage', 'academic.view.wali.kelas', 'academic.teaching.view']}>
                        <WaliKelasPage />
                      </ProtectedRoute>
                    } />
                    
                    {/* Sarpras Routes */}
                    <Route path="/sarpras/dashboard" element={
                      <ProtectedRoute requiredCapability="sarpras.inventory.view.list">
                        <SarprasDashboard />
                      </ProtectedRoute>
                    } />
                    <Route path="/sarpras/inventory" element={
                      <ProtectedRoute requiredCapability="sarpras.inventory.view.list">
                        <SarprasInventoryPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/sarpras/loans" element={
                      <ProtectedRoute requiredCapability={['sarpras.loans.view.list', 'sarpras.loans.request']}>
                        <SarprasLoansPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/sarpras/maintenance" element={
                      <ProtectedRoute requiredCapability="sarpras.repairs.view.list">
                        <SarprasMaintenancePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/sarpras/cetak-berkas" element={
                      <ProtectedRoute requiredCapability="sarpras.inventory.view.list">
                        <CetakBerkasSarprasPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/sarpras/catalog" element={
                      <ProtectedRoute requiredRoles={['SUPERADMIN', 'ADMIN']}>
                        <SarprasCatalogPage />
                      </ProtectedRoute>
                    } />
                    
                    {/* Rapor & CBT Routes */}
                    <Route path="/rapor/dashboard" element={<Navigate to="/rapor/input-nilai" replace />} />
                    <Route path="/rapor/penilaian" element={<Navigate to="/rapor/input-nilai" replace />} />
                    <Route path="/rapor" element={<Navigate to="/rapor/input-nilai" replace />} />
                    <Route path="/rapor/cetak" element={
                      <ProtectedRoute requiredCapability={[
                        'academic.homeroom.manage',
                        'academic.teaching.view',
                        'academic.manage.academic',
                        'hubin.pkl.manage',
                        'hubin.guidance.manage',
                        'dashboard.view.hubin',
                        'dashboard.view.walikelas',
                      ]}>
                        <CetakRaporPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/cetak-rapor" element={<Navigate to="/rapor/cetak" replace />} />
                    <Route path="/rapor/staging" element={
                      <ProtectedRoute requiredCapability={['academic.homeroom.manage', 'academic.teaching.view', 'academic.manage.academic']}>
                        <RaporStagingPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/p5" element={
                      <ProtectedRoute requiredCapability={['academic.teaching.view', 'academic.homeroom.manage', 'academic.manage.academic', 'dashboard.view.kepsek']}>
                        <P5Page />
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/eskul" element={
                      <ProtectedRoute requiredCapability={['academic.activities.grades.manage', 'academic.activities.grades.view', 'academic.teaching.view', 'academic.homeroom.manage', 'academic.manage.academic', 'kesiswaan.schedules.view.list', 'dashboard.view.kepsek']}>
                        <NilaiEskulPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/pkl" element={
                      <ProtectedRoute requiredCapability={['hubin.pkl.manage', 'hubin.guidance.manage', 'hubin.pkl.view.list', 'academic.homeroom.manage', 'academic.teaching.view', 'academic.manage.academic']}>
                        <RaporPklPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/settings" element={
                      <ProtectedRoute requiredCapability={['academic.manage.academic', 'dashboard.view.kepsek', 'core.sekolah.update.profile']}>
                        <RaporSettingsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/cbt/dashboard" element={<Navigate to="/dashboard?tab=kurikulum&subtab=cbt" replace />} />
                    <Route path="/cbt/bank-soal" element={
                      <ProtectedRoute requiredCapability={['cbt.bank.view', 'cbt.bank.manage']}>
                        <CbtBankSoalPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/cbt/jadwal" element={
                      <ProtectedRoute requiredCapability={['cbt.jadwal.view', 'cbt.jadwal.manage']}>
                        <CbtJadwalPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/cbt/sesi" element={
                      <ProtectedRoute requiredCapability={['cbt.sesi.monitor', 'cbt.jadwal.manage']}>
                        <CbtSesiPage />
                      </ProtectedRoute>
                    } />
                    
                    {/* Cooperative Routes */}
                    <Route path="/menu/cooperative" element={<Navigate to="/cooperative/dashboard" replace />} />
                    <Route path="/cooperative/dashboard" element={
                      <ProtectedRoute>
                        <CoopDashboard />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/members" element={
                      <ProtectedRoute requiredCapability="cooperative.members.view.list">
                        <CoopMembers />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/savings" element={
                      <ProtectedRoute requiredCapability="cooperative.savings.view.history">
                        <CoopSavings />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/savings/manage" element={
                      <ProtectedRoute requiredCapability={['cooperative.savings.deposit', 'cooperative.savings.view.list']}>
                        <CoopSavings />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/loans" element={
                      <ProtectedRoute requiredCapability="cooperative.loans.apply">
                        <CoopLoans />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/loans/manage" element={
                      <ProtectedRoute requiredCapability={['cooperative.loans.approve', 'cooperative.loans.reject', 'cooperative.loans.view.list']}>
                        <CoopLoans />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/loans/:id" element={
                      <ProtectedRoute requiredCapability={['cooperative.loans.view.detail', 'cooperative.loans.apply']}>
                        <CoopLoanDetail />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/pos" element={
                      <ProtectedRoute requiredCapability={['cooperative.store.view.catalog', 'cooperative.store.orders.manage', 'cooperative.store.transactions.view']}>
                        <CoopPOS />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/vouchers" element={
                      <ProtectedRoute requiredCapability={['cooperative.points.view', 'cooperative.vouchers.view.list']}>
                        <CoopVouchers />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/vouchers/manage" element={
                      <ProtectedRoute requiredCapability={['cooperative.vouchers.view.list', 'cooperative.vouchers.manage']}>
                        <CoopVouchers />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/ppob" element={
                      <ProtectedRoute requiredCapability="cooperative.ppob.manage.products">
                        <CoopPPOB />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/cash-bank" element={
                      <ProtectedRoute requiredCapability={['cooperative.reports.view.financial', 'cooperative.savings.deposit', 'cooperative.dashboard.view.overview']}>
                        <CoopCashBank />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/chart-of-accounts" element={
                      <ProtectedRoute requiredCapability="cooperative.reports.view.financial">
                        <CoopChartOfAccounts />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/accounts" element={<Navigate to="/cooperative/chart-of-accounts" replace />} />
                    <Route path="/cooperative/reports" element={
                      <ProtectedRoute requiredCapability="cooperative.reports.view.financial">
                        <CoopReports />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/accounting" element={
                      <ProtectedRoute requiredCapability="cooperative.reports.view.financial">
                        <CoopReports />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/settings" element={
                      <ProtectedRoute requiredCapability="cooperative.settings.view">
                        <CoopSettings />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/products" element={
                      <ProtectedRoute requiredCapability={['cooperative.store.products.view.list', 'cooperative.store.view.catalog']}>
                        <CoopProducts />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/inventory-report" element={
                      <ProtectedRoute requiredCapability="cooperative.store.products.view.list">
                        <CoopInventoryReport />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/sales-report" element={
                      <ProtectedRoute requiredCapability={['cooperative.store.transactions.view', 'cooperative.reports.view.financial', 'cooperative.dashboard.view.overview']}>
                        <CoopSalesReport />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/shu" element={
                      <ProtectedRoute requiredCapability="cooperative.savings.view.history">
                        <CoopSHU />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/shu/manage" element={
                      <ProtectedRoute requiredCapability="cooperative.shu.view.report">
                        <CoopSHU />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/announcements" element={
                      <ProtectedRoute requiredCapability="cooperative.announcements.view.list">
                        <CoopAnnouncements />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/tickets" element={
                      <ProtectedRoute requiredCapability={['cooperative.tickets.create', 'cooperative.tickets.view.list']}>
                        <CoopTickets />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/tickets/manage" element={
                      <ProtectedRoute requiredCapability="cooperative.tickets.view.list">
                        <CoopTickets />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/tickets/:id" element={
                      <ProtectedRoute requiredCapability={['cooperative.tickets.view.detail', 'cooperative.tickets.create']}>
                        <CoopTicketDetail />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/suppliers" element={
                      <ProtectedRoute requiredCapability="cooperative.store.products.view.list">
                        <CoopSuppliers />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/assets" element={
                      <ProtectedRoute requiredCapability={['cooperative.assets.view.list', 'cooperative.dashboard.view.overview']}>
                        <CoopAssets />
                      </ProtectedRoute>
                    } />
                    <Route path="/cooperative/rat" element={
                      <ProtectedRoute requiredCapability={['cooperative.rat.manage', 'cooperative.rat.view', 'cooperative.rat.vote']}>
                        <CoopRatMeeting />
                      </ProtectedRoute>
                    } />
                    {/* Billing & Service Center Canonical Routes */}
                    <Route path="/billing/checkout" element={
                      <ProtectedRoute requiredCapability={['billing.my.subscription.create', 'billing.my.subscription.upgrade', 'billing.subscriptions.choose.plan', 'billing.invoices.pay']}>
                        <CheckoutPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/billing/my-subscription" element={<Navigate to="/service-center?tab=status" replace />} />
                    <Route path="/billing" element={
                      <ProtectedRoute requiredCapability="billing.my.subscription.view">
                        <Navigate to="/service-center?tab=status" replace />
                      </ProtectedRoute>
                    } />
                    <Route path="/billing/dashboard" element={
                      <ProtectedRoute requiredCapability="billing.subscriptions.view.list">
                        <Navigate to="/service-center?tab=status" replace />
                      </ProtectedRoute>
                    } />
                    {/* Redirects from legacy billing paths to Service Center canonical tabs */}
                    <Route path="/billing/plans" element={<Navigate to="/service-center?tab=catalog" replace />} />
                    <Route path="/billing/subscriptions" element={<Navigate to="/service-center?tab=status" replace />} />
                    <Route path="/management/subscriptions" element={<Navigate to="/service-center?tab=status" replace />} />
                    <Route path="/billing/billings" element={<Navigate to="/service-center?tab=invoices" replace />} />
                    <Route path="/billing/invoices" element={<Navigate to="/service-center?tab=invoices" replace />} />
                    <Route path="/billing/payments" element={<Navigate to="/service-center?tab=payments" replace />} />
                    <Route path="/billing/approvals" element={<Navigate to="/service-center?tab=status" replace />} />
                    <Route path="/billing/settings" element={<Navigate to="/service-center?tab=status" replace />} />
                    <Route path="/billing/reports" element={<Navigate to="/service-center?tab=status" replace />} />

                    <Route path="/users" element={
                      <ProtectedRoute requiredCapability="core.users.view.list">
                        <UsersPage />
                      </ProtectedRoute>
                    } />
                    {isSaas && (
                      <>
                        {/* Owner-only: Tenants management */}
                        <Route path="/tenants" element={
                          <ProtectedRoute requiredCapability="core.tenants.view.list">
                            <TenantsPage />
                          </ProtectedRoute>
                        } />
                      </>
                    )}

                    {/* Superadmin Platform Backups (ALWAYS ACCESSIBLE TO SUPERADMIN) */}
                    <Route path="/superadmin/backups" element={
                      <ProtectedRoute requiredCapability="academic.backups.view.list">
                        <BackupsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/superadmin/backup" element={<Navigate to="/superadmin/backups" replace />} />

                    {/* Preset Global Master Routes (ALWAYS ACCESSIBLE TO SUPERADMIN) */}
                    <Route path="/superadmin/mapel-presets" element={<MapelPresetsPage />} />
                    <Route path="/superadmin/topik-presets" element={<TopikPresetsPage />} />
                    <Route path="/superadmin/library-templates" element={<LibraryTemplatesPage />} />
                    <Route path="/superadmin/library" element={<LibraryTemplatesPage />} />
                    <Route path="/superadmin/calendar-presets" element={<CalendarPresetsPage />} />
                    <Route path="/superadmin/jurusan-presets" element={<JurusanPresetsPage />} />
                    <Route path="/superadmin/kurikulum-standards" element={<KurikulumStandardsPage />} />
                    <Route path="/superadmin/wilayah" element={<WilayahPresetsPage />} />
                    <Route path="/superadmin/wilayah-presets" element={<Navigate to="/superadmin/wilayah" replace />} />
                    <Route path="/preset-global/wilayah" element={<Navigate to="/superadmin/wilayah" replace />} />

                    {/* Preset Global Aliases & Canonical Fallbacks */}
                    <Route path="/preset-global/mapel" element={<Navigate to="/superadmin/mapel-presets" replace />} />
                    <Route path="/preset-global/topik" element={<Navigate to="/superadmin/topik-presets" replace />} />
                    <Route path="/preset-global/library" element={<Navigate to="/superadmin/library-templates" replace />} />
                    <Route path="/preset-global/library-templates" element={<Navigate to="/superadmin/library-templates" replace />} />
                    <Route path="/preset-global/bank-library" element={<Navigate to="/superadmin/library-templates" replace />} />
                    <Route path="/preset-global/kalender" element={<Navigate to="/superadmin/calendar-presets" replace />} />
                    <Route path="/preset-global/jurusan" element={<Navigate to="/superadmin/jurusan-presets" replace />} />
                    <Route path="/preset-global/standar-jp" element={<Navigate to="/superadmin/kurikulum-standards" replace />} />
                    <Route path="/superadmin/preset-mapel" element={<Navigate to="/superadmin/mapel-presets" replace />} />
                    <Route path="/superadmin/preset-topik" element={<Navigate to="/superadmin/topik-presets" replace />} />
                    <Route path="/superadmin/preset-library" element={<Navigate to="/superadmin/library-templates" replace />} />
                    <Route path="/superadmin/preset-kalender" element={<Navigate to="/superadmin/calendar-presets" replace />} />
                    <Route path="/superadmin/preset-jurusan" element={<Navigate to="/superadmin/jurusan-presets" replace />} />
                    <Route path="/superadmin/preset-standar-jp" element={<Navigate to="/superadmin/kurikulum-standards" replace />} />




                    <Route path="/komunikasi" element={<CommunicationCenterPage />} />
                    <Route path="/support" element={<SupportHelpdeskPage />} />
                    {/* Services Catalog (Internal Admin / School Store) */}
                    <Route path="/catalog" element={
                      <ProtectedRoute requiredCapability="billing.my.subscription.view">
                        <CatalogPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/services" element={<Navigate to="/catalog" replace />} />
                    <Route path="/services-catalog" element={<Navigate to="/catalog" replace />} />

                    {/* Unified Service Hub (Langganan & Lisensi Aktif) */}
                    <Route path="/service-center" element={
                      <ProtectedRoute requiredCapability="billing.my.subscription.view">
                        <ServiceCenterPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/documents" element={
                      <ProtectedRoute
                        requiredCapability={[
                          'documents.view.list',
                          'documents.upload',
                          'documents.delete'
                        ]}
                      >
                        <DocumentCenterPage />
                      </ProtectedRoute>
                    } />
                    <Route
                      path="/documents/activities"
                      element={
                        <ProtectedRoute requiredCapability="documents.view.list">
                          <DocumentActivityPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/documents/member-docs"
                      element={
                        <ProtectedRoute requiredCapability="academic.students.view.detail">
                           <MemberDocsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/reports" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <ReportsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route path="/notifications/trial-sequence" element={
                      <ProtectedRoute requiredCapability="notify.send.test_email">
                        <TrialEmailSequencePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/notifications/whatsapp-health" element={
                      <ProtectedRoute requiredCapability="notify.check.status">
                        <WhatsAppHealthPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/notifications/preferences" element={<NotificationsPage />} />
                    <Route path="/notifications/my" element={<NotificationsPage />} />
                    <Route path="/notifications/subscriptions" element={
                      <ProtectedRoute requiredCapability="notify.push.view.subscriptions">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <SubscriptionList />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    {/* Attendance routes */}
                    <Route path="/attendance" element={<Navigate to="/attendance/dashboard" replace />} />
                    
                    <Route path="/attendance/dashboard" element={
                      <ProtectedRoute requiredCapability="attendance.sessions.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <AttendanceDashboardPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    
                    {/* Restricted to Active Petugas & Admin */}
                    <Route element={<PetugasRoute />}>
                      <Route path="/attendance/monitoring" element={
                        <ProtectedRoute requiredCapability="attendance.sessions.view.list">
                          <AttendanceErrorBoundary>
                            <MonitoringKbmPage />
                          </AttendanceErrorBoundary>
                        </ProtectedRoute>
                      } />
                    </Route>

                    {/* Open to all authenticated (Role & capability inside page) */}
                    <Route path="/attendance/settings" element={
                      <ProtectedRoute requiredCapability="attendance.events.view.list">
                        <AttendanceSettingsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/jadwal-kegiatan" element={
                      <ProtectedRoute requiredCapability="attendance.schedules.view.list">
                        <JadwalKegiatanPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/pembina-upacara" element={
                      <ProtectedRoute requiredCapability="attendance.schedules.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <JadwalPembinaUpacaraPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/anggota-kegiatan-eskul" element={
                      <ProtectedRoute requiredCapability="attendance.schedules.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <AnggotaKegiatanEskulPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/anggota-eskul" element={
                      <ProtectedRoute requiredCapability="attendance.schedules.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <AnggotaKegiatanEskulPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/anggota-eskul" element={
                      <ProtectedRoute requiredCapability="attendance.schedules.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <AnggotaKegiatanEskulPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/anggota-kegiatan-eskul" element={
                      <ProtectedRoute requiredCapability="attendance.schedules.view.list">
                        <Suspense fallback={<div className="p-8"><Loader /></div>}>
                          <AnggotaKegiatanEskulPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    {/* Removed deprecated attendance pages: kegiatan, manual */}
                    <Route element={<PetugasRoute />}>
                    </Route>
                    <Route path="/attendance/staging" element={
                      <ProtectedRoute requiredCapability={['academic.manage.academic', 'attendance.officers.manage', 'kesiswaan.schedules.manage', 'dashboard.view.kesiswaan']}>
                        <AttendanceStagingPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/tracking-siswa" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <TrackingSiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/petugas" element={
                      <ProtectedRoute requiredCapability="attendance.officers.manage">
                        <PetugasPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/devices" element={
                      <ProtectedRoute requiredCapability="attendance.sessions.view.list">
                        <DeviceManagementPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/log-akses" element={
                      <ProtectedRoute requiredCapability={['attendance.gate.view.logs', 'attendance.gate.tap.entry', 'attendance.gate.tap.exit', 'attendance.sessions.create']}>
                        <LogAksesGerbangPage />
                      </ProtectedRoute>
                    } />

                    <Route path="/attendance/rekap" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <RekapPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/rekap/siswa-bulanan" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <RekapBulananSiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/rekap/kelas-bulanan" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <RekapPage initialTab="BULANAN_KELAS" />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/rekap/mapel-bulanan" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <RekapPage initialTab="BULANAN_MAPEL" />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/rekap/siswa-harian" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <RekapHarianSiswaPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/jenis-kegiatan" element={
                      <ProtectedRoute requiredCapability="academic.activities.types.view">
                        <JenisKegiatanMasterPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/guru-monitoring" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <GuruMonitoringPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/rekam-wajah" element={
                      <ProtectedRoute requiredCapability="attendance.gate.face.verify">
                        <FaceTemplatePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/my-attendance" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <MyAttendancePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/riwayat-ajar" element={
                      <ProtectedRoute requiredCapability="attendance.reports.view">
                        <RiwayatAjarPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/cetak-berkas" element={
                      <ProtectedRoute requiredCapability="attendance.sessions.view.list">
                        <CetakBerkasAbsensiPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/settings" element={
                      <ProtectedRoute requiredCapability={['core.sekolah.view.profile', 'core.sekolah.view.profile']}>
                        <SettingsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/settings/tenant" element={<Navigate to="/settings" replace />} />
                    <Route path="/settings/whatsapp" element={
                      <ProtectedRoute requiredCapability="core.tenants.update">
                        <WhatsappSettingsPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/academic/expo" element={
                      <ProtectedRoute requiredCapability={['academic.teaching.view', 'whatsapp.manage.config', 'academic.manage.academic']}>
                        <ExpoGuestbookPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/settings/dapodik" element={
                      <ProtectedRoute requiredCapability="academic.dapodik.view">
                        <DapodikIntegrationPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/settings/backup" element={
                      <ProtectedRoute requiredCapability="academic.backups.view.list">
                        <BackupPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/settings/system-update" element={
                      <ProtectedRoute requiredCapability="core.sekolah.update.profile">
                        <SystemUpdatePage />
                      </ProtectedRoute>
                    } />
                    <Route path="/settings/easy-tunnel" element={
                      <ProtectedRoute requiredCapability="core.sekolah.update.profile">
                        <EasyTunnelPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/profile/:id" element={<ProfilePage />} />
                    <Route path="/components-demo" element={<ComponentsDemo />} />
                    <Route path="/management/menus" element={
                      <ProtectedRoute requiredRole="SUPERADMIN" requiredCapability="core.menu.view.list">
                        <MenuManagementPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/management/roles" element={
                      <ProtectedRoute requiredRole="SUPERADMIN" requiredCapability="core.users.view.roles">
                        <RoleManagementPage />
                      </ProtectedRoute>
                    } />
                    <Route path="/management/web-sekolah" element={
                      <ProtectedRoute>
                        <WebSekolahCmsPage />
                      </ProtectedRoute>
                    } />

                    {/* ── UNIFIED FULL-SCREEN PORTAL MODULES (AcademicPageLayout + Topbar) ── */}
                    {/* Kurikulum Jadwal Builder */}
                    <Route path="/kurikulum/jadwal" element={
                      <ProtectedRoute requiredCapability="academic.schedules.view.list">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <JadwalPelajaranPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    {/* Delegasi Pengajar KBM (Teaching Proxy) */}
                    <Route path="/kurikulum/jadwal-delegasi" element={
                      <ProtectedRoute requiredCapability="academic.schedules.view.list">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <JadwalDelegasiPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    {/* WhatsApp Chat Log */}
                    <Route path="/notifications/wa-chat-logs" element={
                      <ProtectedRoute requiredCapability="whatsapp.manage.config">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen" style={{ background: '#111b21' }}>
                            <div className="w-10 h-10 border-4 border-emerald-600/20 border-t-emerald-500 rounded-full animate-spin" />
                          </div>
                        }>
                          <WhatsAppChatLogPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/notifications/wa-onboarding" element={
                      <ProtectedRoute requiredCapability="whatsapp.manage.config">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen" style={{ background: '#111b21' }}>
                            <div className="w-10 h-10 border-4 border-emerald-600/20 border-t-emerald-500 rounded-full animate-spin" />
                          </div>
                        }>
                          <WhatsAppOnboardingPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/attendance/sesi" element={<Navigate to="/attendance/ops?tab=sesi" replace />} />
                    <Route path="/attendance/gate" element={<Navigate to="/attendance/ops" replace />} />
                    <Route path="/attendance/live-status" element={<Navigate to="/attendance/monitoring" replace />} />
                    <Route path="/attendance/face-templates" element={<Navigate to="/attendance/rekam-wajah" replace />} />
                    <Route path="/attendance/ops" element={
                      <ProtectedRoute requiredCapability={['attendance.sessions.view.list', 'attendance.gate.tap.exit', 'attendance.sessions.create']}>
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <AttendanceErrorBoundary>
                            <AttendanceOpsPage />
                          </AttendanceErrorBoundary>
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/piket" element={<Navigate to="/dashboard?tab=kelola&subtab=GURU_KBM" replace />} />
                    <Route path="/meja-piket" element={<Navigate to="/dashboard?tab=kelola&subtab=GURU_KBM" replace />} />
                    <Route path="/kesiswaan/piket" element={
                      <ProtectedRoute>
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <PiketPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/pos-keamanan" element={
                      <ProtectedRoute requiredCapability={['attendance.gate.tap.entry', 'attendance.scan', 'attendance.piket.view', 'attendance.schedules.view.list']}>
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <PiketSecurityStandalonePage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/kesiswaan/monitoring" element={
                      <ProtectedRoute requiredCapability="dashboard.view.kesiswaan">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <MonitoringKesiswaanPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/billing/rab-calculator" element={
                      <ProtectedRoute>
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <RABCalculatorPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/nilai" element={
                      <ProtectedRoute requiredCapability="academic.teaching.view">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <InputNilaiPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/rapor/input-nilai" element={
                      <ProtectedRoute requiredCapability="academic.teaching.view">
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <InputNilaiPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/evaluasi-kinerja" element={
                      <ProtectedRoute>
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <EvaluasiKinerjaGuruPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/management/platform-compliance" element={
                      <ProtectedRoute>
                        <Suspense fallback={
                          <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                          </div>
                        }>
                          <PlatformComplianceFollowUpPage />
                        </Suspense>
                      </ProtectedRoute>
                    } />
                    <Route path="/kurikulum/kepatuhan-platform" element={<Navigate to="/management/platform-compliance" replace />} />
                  </Route>
                </Route>

                {/* Public & Verification standalone routes */}
                <Route path="/rab-calculator" element={<Navigate to="/billing/rab-calculator" replace />} />
                <Route path="/verify-siplah" element={<SIPLaHAuditVerifyPage />} />
                <Route path="/verify-siplah/:hash" element={<SIPLaHAuditVerifyPage />} />
                <Route path="/audit/siplah" element={<Navigate to="/verify-siplah" replace />} />
                <Route path="/reports/daily-briefing" element={
                  <Suspense fallback={
                    <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                      <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
                    </div>
                  }>
                    <DailyBriefingPage />
                  </Suspense>
                } />
                <Route path="/reports/daily-executive" element={<Navigate to="/reports/daily-briefing" replace />} />

                {/* Catch-all route -> 404 */}
                <Route path="*" element={<Navigate to="/404" replace />} />
              </Routes>
              </Suspense>
            )}
            {isDemoMode && (
              <Suspense fallback={null}>
                <FloatingDemoSwitcher />
              </Suspense>
            )}
            </EcosystemProvider>
          </BrowserRouter>
          </SocketProvider>
        </ConfirmProvider>
      </ThemeProvider>
    </QueryClientProvider>
);
}



export default App;

function UnauthedGate() {
  const location = useLocation();
  const path = String(location.pathname || '');
  const hostname = (typeof window !== 'undefined' ? window.location.hostname : '').toLowerCase();

  // Khusus aplikasi Android / iOS Capacitor, arahkan langsung ke halaman Login / Gateway
  if (isCapacitorApp() || (typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.()))) {
    return <Navigate to="/login" replace />;
  }
  
  // Deteksi domain utama marketing vs domain portal SaaS app
  const isMarketingDomain = hostname === 'absenta.id' || 
                            hostname === 'www.absenta.id' || 
                            hostname === 'localhost' || 
                            hostname === '127.0.0.1';

  const isAppPortalDomain = hostname === 'app.absenta.id' || 
                            hostname === 'portal.absenta.id';

  const isIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
  const isAbsentaSubdomain = hostname.endsWith('.absenta.id');
  const isCustomSchoolDomain =
    Boolean(hostname) &&
    !isMarketingDomain &&
    !isAppPortalDomain &&
    !isIpAddress &&
    !isAbsentaSubdomain;

  // Jalur khusus dokumen tetap ke portal login jika belum terautentikasi
  if (path.startsWith('/documents')) {
    return <Navigate to="/login" replace />;
  }

  // Jika di domain marketing (absenta.id / www.absenta.id), arahkan rute publik ke Landing Page (/home)
  if (isMarketingDomain && (path === '/' || path === '')) {
    return <Navigate to="/home" replace />;
  }

  // Jika di portal app.absenta.id dan mengakses rute registrasi/RAB, biarkan tetap di rute tersebut
  if (isAppPortalDomain) {
    if (path === '/' || path === '') {
      return <Navigate to="/register-tenant" replace />;
    }
  }

  // Untuk custom domain sekolah (misal smkn1plered.sch.id), root '/' langsung membuka Web Publik Sekolah
  if (isCustomSchoolDomain && (path === '/' || path === '')) {
    return (
      <Suspense fallback={null}>
        <PublicPortalPage />
      </Suspense>
    );
  }

  // Untuk subdomain tenant sekolah (seperti smkn1cibinong.absenta.id) atau On-Premise, arahkan ke Portal Login Sekolah (/login)
  return <Navigate to="/login" replace />;
}
