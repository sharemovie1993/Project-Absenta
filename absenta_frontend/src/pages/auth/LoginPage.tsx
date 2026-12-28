import { z } from 'zod';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { Button, Input, Card } from '@/components/ui';
import axiosInstance from '@/lib/axiosInstance';
import { type SystemConfig } from '@/services/systemConfig';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { motion, AnimatePresence } from 'framer-motion';
import { Mail, Lock, ShieldCheck, ArrowRight, AlertCircle, Home, UserCheck, Smartphone, Sparkles, QrCode, Eye, EyeOff, MapPin, Globe } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { RouteAccessBadge } from '@/components/layout/RouteAccessBadge';
import { InfraErrorBoundary } from '../../components/superadmin/infra/InfraErrorBoundary';
import type { ScannedQrPayload } from '@/components/auth/LoginQrScannerModal';
import { DemoRoleSelector } from '@/components/auth/DemoRoleSelector';
import { type DemoRoleProfile } from '@/config/demoProfiles.config';
import { getPublicDemoProfiles, demoQuickLogin } from '@/api/demoProfiles.api';
import { ServerDomainSetupModal } from '@/components/auth/ServerDomainSetupModal';

const LoginQrScannerModal = React.lazy(() =>
  import('@/components/auth/LoginQrScannerModal').then((m) => ({ default: m.LoginQrScannerModal }))
);
import { getSavedServerDomain, isCapacitorApp } from '@/services/serverConfig';
import { useOtaState, checkOtaUpdate } from '@/services/otaUpdateService';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import { isSystemSuperAdmin } from '@/utils/rbac';
import { getUserPositions } from '@/config/navigation.config';
import toast from 'react-hot-toast';
const loginFormSchema = z.object({
  email: z.string().min(1, 'Email atau NISN/NIP wajib diisi'),
  password: z.string().min(1, 'Kata sandi wajib diisi')
});
export default function LoginPage() {
  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('absenta_remember_me') !== 'false';
  });
  const [showPassword, setShowPassword] = useState(false);
  const [credentials, setCredentials] = useState({
    email: (typeof window !== 'undefined' ? localStorage.getItem('absenta_remembered_email') : '') || '',
    password: ''
  });
  const [requires2fa, setRequires2fa] = useState(false);
  const [twoFactorMethods, setTwoFactorMethods] = useState<Array<'TOTP' | 'STATIC_PIN'>>(['TOTP']);
  const [totpCode, setTotpCode] = useState('');
  const [show2faCode, setShow2faCode] = useState(false);
  const [localError, setLocalError] = useState('');
  const [resendStatus, setResendStatus] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle');
  const [resendMessage, setResendMessage] = useState<string>('');
  const [tenantName, setTenantName] = useState('');
  const [tenantLogo, setTenantLogo] = useState<string | null>(null);
  const [tenantMeta, setTenantMeta] = useState<{
    location?: string;
    tagline?: string;
    akreditasi?: string;
    customDomain?: string;
    heroImage?: string | null;
  }>({});
  const [sysConfig, setSysConfig] = useState<SystemConfig | null>(null);
  const [tenantIdDev, setTenantIdDev] = useState<string>('');
  const [devTenants, setDevTenants] = useState<Array<{
    id: string;
    name: string;
    domain?: string | null;
  }>>([]);
  const [devTenantsLoading, setDevTenantsLoading] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isServerModalOpen, setIsServerModalOpen] = useState(false);
  const otaState = useOtaState();

  // Auto-open server configuration gateway if running on mobile and no server is configured yet
  useEffect(() => {
    if (isCapacitorApp() || typeof window !== 'undefined' && (window as Record<string, unknown>).Capacitor?.isNativePlatform?.()) {
      const saved = getSavedServerDomain();
      if (!saved) {
        setIsServerModalOpen(true);
      }
    }
  }, []);

  // Demo Mode Detection: Active on demo.absenta.id, ?demo=1, VITE_DEMO_MODE=true, or local dev mode
  const isDemoEnvironment = useMemo(() => {
    if (typeof window === 'undefined') return false;

    // In Capacitor mobile container, NEVER force demo mode by default unless explicitly configured to demo.absenta.id
    if (isCapacitorApp() || (window as Record<string, unknown>).Capacitor?.isNativePlatform?.()) {
      const savedDomain = getSavedServerDomain();
      return Boolean(savedDomain && (savedDomain.includes('demo') || savedDomain.startsWith('demo.')));
    }
    const hn = window.location.hostname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const isExplicitDemoParam = params.get('demo') === '1' || params.get('demo') === 'true';
    const isDemoDomain = hn.includes('demo') || hn.startsWith('demo.');
    const isEnvDemo = String(import.meta.env.VITE_DEMO_MODE || '').toLowerCase() === 'true';
    const isDev = Boolean(import.meta.env.DEV || import.meta.env.MODE !== 'production' || hn === 'localhost' || hn === '127.0.0.1' || hn.endsWith('.local') || String(import.meta.env.VITE_DEV_MODE || '').toLowerCase() === 'true');
    return isExplicitDemoParam || isDemoDomain || isEnvDemo || isDev;
  }, []);
  const [showManualLogin, setShowManualLogin] = useState(false);
  const [activeLoadingRoleId, setActiveLoadingRoleId] = useState<string | null>(null);
  const [isQuickLoggingIn, setIsQuickLoggingIn] = useState(false);
  const [quickLoginStatus, setQuickLoginStatus] = useState<string>('');

  const {
    loginAction,
    loadUser,
    isAuthenticated,
    isLoading,
    error,
    user
  } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  const { data: demoProfilesRes } = useQuery({
    queryKey: ['public-demo-profiles', tenantIdDev],
    queryFn: () => getPublicDemoProfiles(tenantIdDev || undefined),
    staleTime: 1000 * 60 * 5,
    enabled: isDemoEnvironment,
  });
  const customDemoProfiles = demoProfilesRes?.profiles;

  const handleScanSuccess = useCallback(async (scannedCode: string, payload?: ScannedQrPayload) => {
    if (payload?.isQuickLogin && payload.identifier && payload.password) {
      setCredentials({
        email: payload.identifier,
        password: payload.password
      });
      setIsQuickLoggingIn(true);
      setQuickLoginStatus(`Memverifikasi Quick Login Peserta (${payload.identifier})...`);
      toast.loading('Quick Login CBT terdeteksi! Memverifikasi akun...', { id: 'cbt-quick-login' });
      try {
        const isDevMode = String(import.meta.env.VITE_DEV_MODE || '').toLowerCase() === 'true' && import.meta.env.MODE !== 'production';
        const isLocalhostLogin = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const devTenantArg = isDevMode && isLocalhostLogin ? (tenantIdDev.trim() || undefined) : undefined;
        
        await loginAction(payload.identifier, payload.password, devTenantArg, true);
        toast.success(`Selamat datang ${payload.identifier}! Mengalihkan ke ruang ujian...`, { id: 'cbt-quick-login' });
        navigate('/dashboard?tab=cbt', { replace: true });
      } catch (err: any) {
        toast.error(err?.response?.data?.message || 'Quick Login gagal. Silakan masukkan password manual.', { id: 'cbt-quick-login' });
        setIsQuickLoggingIn(false);
        setShowManualLogin(true);
      }
    } else {
      setCredentials(prev => ({
        ...prev,
        email: scannedCode
      }));
      toast.success('Nomor Peserta / Identitas terdeteksi! Masukkan kata sandi.');
    }
  }, [tenantIdDev, loginAction, navigate]);

  // Intercept cbtAuth Base64 or query params for Passwordless CBT Quick Login
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const cbtAuth = searchParams.get('cbtAuth');
    const uParam = searchParams.get('u') || searchParams.get('username') || searchParams.get('nisn');
    const pParam = searchParams.get('p') || searchParams.get('pin') || searchParams.get('password');

    let quickId = '';
    let quickPin = '';

    if (cbtAuth) {
      try {
        let decodedStr = '';
        try {
          decodedStr = decodeURIComponent(escape(atob(cbtAuth)));
        } catch {
          decodedStr = atob(cbtAuth);
        }
        const parsed = JSON.parse(decodedStr);
        quickId = String(parsed.u || parsed.nisn || parsed.username || '').trim();
        quickPin = String(parsed.p || parsed.pin || parsed.password || '').trim();
      } catch (err) {
        console.warn('[LoginPage] Gagal mendekode token cbtAuth:', err);
      }
    } else if (uParam && pParam) {
      quickId = uParam.trim();
      quickPin = pParam.trim();
    }

    if (quickId && quickPin) {
      setIsQuickLoggingIn(true);
      setQuickLoginStatus(`Memverifikasi Quick Login Peserta (${quickId})...`);

      const executeQuickAuth = async () => {
        try {
          const isDevMode = String(import.meta.env.VITE_DEV_MODE || '').toLowerCase() === 'true' && import.meta.env.MODE !== 'production';
          const isLocalhostLogin = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
          const devTenantArg = isDevMode && isLocalhostLogin ? (tenantIdDev.trim() || undefined) : undefined;

          await loginAction(quickId, quickPin, devTenantArg, true);
          toast.success(`Quick Login Peserta ${quickId} Berhasil! Mengalihkan...`, { id: 'cbt-quick-login' });
          
          // Bersihkan URL query params tanpa reload
          const cleanPath = window.location.pathname;
          window.history.replaceState({}, document.title, cleanPath);

          navigate('/dashboard?tab=cbt', { replace: true });
        } catch (err: any) {
          console.error('[LoginPage] CBT Quick Login Error:', err);
          setIsQuickLoggingIn(false);
          setShowManualLogin(true);
          setCredentials({
            email: quickId,
            password: quickPin
          });
          const errMsg = err?.response?.data?.message || 'Quick Login gagal. Periksa Username / PIN kartu ujian.';
          setLocalError(errMsg);
          toast.error(errMsg, { id: 'cbt-quick-login' });
        }
      };

      const timer = setTimeout(executeQuickAuth, 120);
      return () => clearTimeout(timer);
    }
  }, [tenantIdDev, loginAction, navigate]);
  const [backendNodeId, setBackendNodeId] = useState<string | null>(null);
  const [hideRegisterLink, setHideRegisterLink] = useState(false);
  const features = useMemo(() => [{
    title: "Presensi Wajah AI & Geolokasi",
    desc: "Verifikasi kehadiran menggunakan pendeteksian wajah cerdas dan geofencing lokasi presisi."
  }, {
    title: "Notifikasi Otomatis Orang Tua",
    desc: "Pemberitahuan real-time langsung ke WhatsApp saat siswa masuk, izin, sakit, atau alpa."
  }, {
    title: "Portal Keuangan Terintegrasi",
    desc: "Kemudahan pengelolaan SPP, tagihan otomatis, dan pembayaran via Payment Gateway."
  }, {
    title: "Satu Dasbor Akademik Terpadu",
    desc: "Akses komprehensif untuk nilai, jadwal KBM, e-raport, data siswa, dan guru."
  }, {
    title: "Keamanan Enkripsi End-to-End",
    desc: "Perlindungan data sensitif institusi secara aman dengan standar keamanan tingkat tinggi."
  }], []);
  const [activeFeatureIndex, setActiveFeatureIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveFeatureIndex(prev => (prev + 1) % features.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [features.length]);
  useEffect(() => {
    const initData = async () => {
      try {
        const res = await axiosInstance.get('/auth/registration-preset');
        if (res.data?.success) {
          const preset = res.data.data;
          if (preset.is_single_tenant) {
            if (preset.is_registered) {
              setHideRegisterLink(true);
            } else {
              navigate('/register-tenant', {
                replace: true
              });
              return;
            }
          }
        }
      } catch (err) {
        console.warn('[LoginPage] Gagal memuat status registrasi preset:', err);
      }
      // ── Stale localStorage Guard (on real domain) ───────────────────────
      // When the browser visits smp4.absenta.id but localStorage still holds
      // tenant_domain='t.absenta.id' from a previous session, the system config
      // API will receive X-Tenant-Domain: t and return SMKN1PLERED branding.
      // Clear stale tenant-specific items early, before ANY API call, so the
      // Navbar and system-config load with a clean slate.
      try {
        const hn = window.location.hostname;
        const hnParts = hn.split('.');
        const hnSub = hnParts.length >= 3 ? hnParts[0].toLowerCase() : '';
        const storedDomain = localStorage.getItem('tenant_domain') || '';
        const storedSub = storedDomain.includes('.') ? storedDomain.split('.')[0] : storedDomain;
        if (hnSub && storedSub && hnSub !== storedSub) {
          localStorage.removeItem('tenant_domain');
          localStorage.removeItem('active_system_config');
        }
      } catch {}
      // ─────────────────────────────────────────────────────────────────────

      try {
        const cached = localStorage.getItem('active_system_config');
        if (cached) setSysConfig(JSON.parse(cached));
      } catch {}
      try {
        const hostname = window.location.hostname;
        const isIP = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hostname);
        const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local');
        const isMobile = isCapacitorApp();
        if (isMobile || (!isIP && !isLocalhost)) {
          const [tenantRes, portalRes] = await Promise.all([
            axiosInstance.get('/auth/tenant-info').catch(() => null),
            axiosInstance.get('/public/portal/profile').catch(() => null),
          ]);
          if (tenantRes?.data?.success) {
            setTenantName(tenantRes.data.data?.name || '');
            setTenantLogo(tenantRes.data.data?.logo_url || null);
          }
          if (portalRes?.data?.success && portalRes.data.data) {
            const p = portalRes.data.data;
            if (p.nama && !tenantRes?.data?.data?.name) setTenantName(p.nama);
            if (p.logo_url && !tenantRes?.data?.data?.logo_url) setTenantLogo(p.logo_url);
            const loc = [p.kota, p.provinsi].filter(Boolean).join(', ');
            setTenantMeta({
              location: loc || undefined,
              tagline: p.web_config?.hero_subtitle || undefined,
              akreditasi: p.akreditasi || undefined,
              customDomain: p.custom_domain || undefined,
              heroImage: Array.isArray(p.web_config?.hero_images) ? p.web_config.hero_images[0] || null : null,
            });
          }
        }
      } catch (e) {}
      try {
        const nodeId = (window as Record<string, unknown>).__BACKEND_NODE_ID__;
        if (nodeId) setBackendNodeId(String(nodeId));
      } catch {}
      const isDev = String(import.meta.env.VITE_DEV_MODE || '').toLowerCase() === 'true' && import.meta.env.MODE !== 'production';
      // Only show dev tenant selector when running on localhost.
      // When accessed via a real domain (e.g. smp4.absenta.id), the tenant
      // is already determined by the domain — no need for the dropdown, and
      // calling /auth/dev/tenants would 403 (backend rejects non-localhost hosts).
      const hostnameNow = window.location.hostname;
      const isLocalhostNow = hostnameNow === 'localhost' || hostnameNow === '127.0.0.1' || hostnameNow.endsWith('.local');
      if (isDev && isLocalhostNow) {
        setDevTenantsLoading(true);
        try {
          const res = await axiosInstance.get('/auth/dev/tenants');
          if (res.data?.success) setDevTenants(res.data.data);

          // Auto-select from URL param
          const params = new URLSearchParams(window.location.search);
          const tid = params.get('tenantId');
          if (tid) setTenantIdDev(tid);
        } catch {}
        setDevTenantsLoading(false);
      }
    };
    initData();
  }, []);
  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    try {
      const isDevMode = String(import.meta.env.VITE_DEV_MODE || '').toLowerCase() === 'true' && import.meta.env.MODE !== 'production';
      const isLocalhostLogin = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      // Only pass tenantIdDev when on localhost (dev dropdown). When accessed via real domain, 
      // the backend resolves the tenant from the Host header automatically.
      const devTenantArg = isDevMode && isLocalhostLogin ? (tenantIdDev.trim() || undefined) : undefined;

      // Persist / clear remembered identifier according to checkbox preference
      if (rememberMe) {
        if (credentials.email) {
          localStorage.setItem('absenta_remembered_email', credentials.email.trim());
        }
        localStorage.setItem('absenta_remember_me', 'true');
      } else {
        localStorage.removeItem('absenta_remembered_email');
        localStorage.setItem('absenta_remember_me', 'false');
      }

      await loginAction(
        credentials.email,
        credentials.password,
        devTenantArg,
        rememberMe,
        requires2fa ? totpCode.trim() : undefined
      );
    } catch (err) {
      const errorObj = err as {
        requires2fa?: boolean;
        code?: string;
        twoFactorMethods?: Array<'TOTP' | 'STATIC_PIN'>;
        response?: {
          data?: {
            message?: string;
            reason?: string;
            error?: string;
            requires2fa?: boolean;
            twoFactorMethods?: Array<'TOTP' | 'STATIC_PIN'>;
            redirectUrl?: string;
            tenantName?: string;
            tenantDomain?: string;
          };
          status?: number;
        };
        message?: string;
      };
      const data = errorObj?.response?.data;
      const is2faChallenge =
        Boolean(errorObj?.requires2fa) ||
        Boolean(data?.requires2fa) ||
        errorObj?.code === 'TWO_FACTOR_REQUIRED' ||
        data?.error === 'TWO_FACTOR_REQUIRED' ||
        data?.error === 'INVALID_2FA_CODE';

      if (is2faChallenge) {
        const resolvedMethods =
          Array.isArray(errorObj?.twoFactorMethods) && errorObj.twoFactorMethods.length > 0
            ? errorObj.twoFactorMethods
            : Array.isArray(data?.twoFactorMethods) && data.twoFactorMethods.length > 0
              ? data.twoFactorMethods
              : (['TOTP'] as Array<'TOTP' | 'STATIC_PIN'>);
        setTwoFactorMethods(resolvedMethods);
        setRequires2fa(true);
        if (errorObj?.code === 'TWO_FACTOR_REQUIRED' || data?.error === 'TWO_FACTOR_REQUIRED') {
          useAuthStore.setState({ error: null });
          setLocalError('');
          const hasPin = resolvedMethods.includes('STATIC_PIN');
          const hasTotp = resolvedMethods.includes('TOTP');
          toast(
            hasTotp && hasPin
              ? 'Masukkan 6 digit Google Authenticator atau PIN Cadangan Statis Anda.'
              : hasPin
                ? 'Masukkan PIN 2FA Statis Anda untuk melanjutkan.'
                : 'Masukkan 6 digit kode Google Authenticator dari HP Anda.',
            { icon: '🔐' }
          );
          return;
        }
      }
      if (errorObj?.response?.status === 403 && String(data?.reason).toUpperCase() === 'REDIRECT_REQUIRED' && data?.redirectUrl) {
        navigate('/subdomain-redirect', {
          replace: true,
          state: {
            redirectUrl: data.redirectUrl,
            tenantName: data.tenantName,
            tenantDomain: data.tenantDomain
          }
        });
        return;
      }
      setLocalError(data?.message || errorObj.message || 'Gagal masuk');
    }
  }, [credentials, tenantIdDev, loginAction, navigate, rememberMe, requires2fa, totpCode]);
  const handleDemoRoleLogin = useCallback(async (profile: DemoRoleProfile) => {
    setActiveLoadingRoleId(profile.id);
    setLocalError('');
    try {
      const isDevMode = String(import.meta.env.VITE_DEV_MODE || '').toLowerCase() === 'true' && import.meta.env.MODE !== 'production';
      const isLocalhostLogin = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const devTenantArg = isDevMode && isLocalhostLogin ? (tenantIdDev.trim() || '2acb7e12-d264-4784-8262-8f7369061542') : '2acb7e12-d264-4784-8262-8f7369061542';
      sessionStorage.setItem('is_demo_session', 'true');
      sessionStorage.setItem('demo_active_role', profile.title);
      sessionStorage.setItem('demo_active_name', profile.simulatedName);

      // Jika profil Orang Tua -> Gunakan Magic Token Access
      if (profile.roleCode === 'ORANG_TUA' || profile.id === 'demo-ortu') {
        const parentMagicToken = 'absenta-demo-parent-magic-token-2026';
        localStorage.setItem('parent_access_token', parentMagicToken);
        toast.success(`Selamat datang, ${profile.simulatedName}!`, {
          id: 'demo-login'
        });
        window.location.href = `/parent-app?token=${parentMagicToken}`;
        return;
      }
      toast.loading(`Masuk sebagai ${profile.title}...`, {
        id: 'demo-login'
      });

      // 1. Coba 1-Click Demo Login Backend Endpoint (Mendukung Akun Guru Terpetakan)
      try {
        const demoRes = await demoQuickLogin(profile.id, devTenantArg);
        if (demoRes?.success && demoRes?.data?.token) {
          const { token, refreshToken, user: authUser } = demoRes.data;
          localStorage.setItem('access_token', token);
          if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
          if (authUser?.tenant_id) localStorage.setItem('tenant_id', authUser.tenant_id);

          useAuthStore.setState({
            token,
            refreshToken,
            user: authUser,
            tenantId: authUser?.tenant_id || null,
            isAuthenticated: true,
          });

          await loadUser();

          toast.success(`Selamat datang, ${profile.simulatedName}!`, {
            id: 'demo-login'
          });
          return;
        }
      } catch (quickErr) {
        console.warn('[LoginPage] 1-Click demoLogin fallback ke loginAction:', quickErr);
      }

      // 2. Fallback jika offline atau akun simulasi lokal
      await loginAction(profile.email, profile.password || 'password123', devTenantArg);
      toast.success(`Selamat datang, ${profile.simulatedName}!`, {
        id: 'demo-login'
      });
    } catch (err: unknown) {
      toast.dismiss('demo-login');
      const errorObj = err as {
        response?: {
          data?: {
            message?: string;
          };
        };
        message?: string;
      };
      const data = errorObj?.response?.data;
      setLocalError(data?.message || errorObj?.message || 'Gagal menghubungkan sesi demo');
      setActiveLoadingRoleId(null);
    }
  }, [tenantIdDev, loginAction]);
  const handleResendVerification = useCallback(async () => {
    setResendStatus('loading');
    setResendMessage('');
    try {
      if (!credentials.email) {
        setResendStatus('error');
        setResendMessage('Mohon isi email Anda.');
        return;
      }
      const res = await (await import('../../api/auth.api')).resendVerification(credentials.email);
      if (res.success) {
        setResendStatus('sent');
        setResendMessage('Email verifikasi terkirim. Cek inbox/spam.');
      } else {
        setResendStatus('error');
        setResendMessage(res.message || 'Gagal kirim ulang.');
      }
    } catch (err) {
      const errorObj = err as {
        response?: {
          data?: {
            message?: string;
          };
        };
      };
      setResendStatus('error');
      setResendMessage(errorObj?.response?.data?.message || 'Gagal kirim ulang.');
    }
  }, [credentials.email]);
  if (isAuthenticated) {
    const authState = useAuthStore.getState();
    const currentUser = user || authState.user;
    const sub = authState.subscription;
    const positions = getUserPositions(currentUser);
    const roleName = currentUser?.role?.name || (currentUser as Record<string, unknown>)?.roleName || '';
    const tenantId = (currentUser as any)?.tenant_id;
    const isSuper = isSystemSuperAdmin(roleName, tenantId);

    // Platform Superadmin should NEVER be routed to school onboarding
    if (isSuper) {
      return <Navigate to={location.state?.from?.pathname || '/tenants'} replace />;
    }

    const demoRole = (sessionStorage.getItem('demo_active_role') || '').toUpperCase();
    const isPureGerbang = (positions.includes('GERBANG') || demoRole.includes('GERBANG') || demoRole.includes('SATPAM')) && !positions.includes('GURU') && roleName !== 'GURU';

    // Posisi Netral: Apapun jabatan atau posisinya,
    // Base role GURU selalu ke Dashboard Guru (/dashboard),
    // Base role SISWA selalu ke Dashboard Siswa (/dashboard).
    let defaultHome = '/dashboard';
    if (isPureGerbang) {
      defaultHome = '/attendance/ops';
    }

    const hasCompletedOnboarding = authState.hasCompletedOnboarding;
    const isAdmin = roleName === 'ADMIN';

    const fromPath = location.state?.from?.pathname;
    const effectiveTarget = fromPath && fromPath !== '/' && fromPath !== '/dashboard' ? fromPath : defaultHome;

    // Redirect to onboarding if not completed yet (only for school admins)
    const target = sub?.status === 'PENDING_PAYMENT' ? '/billing' : !hasCompletedOnboarding && isAdmin ? '/onboarding' : effectiveTarget;
    return <Navigate to={target} replace />;
  }
  const containerVariants = {
    hidden: {
      opacity: 0
    },
    visible: {
      opacity: 1,
      transition: {
        duration: 0.4,
        ease: "easeOut" as Record<string, unknown>
      }
    }
  };
  const itemVariants = {
    hidden: {
      opacity: 0
    },
    visible: {
      opacity: 1
    }
  };

  // ── OVERLAY PROSES QUICK LOGIN PESERTA (JIKA AKTIF) ──
  if (isQuickLoggingIn) {
    return (
      <InfraErrorBoundary hardeningModuleKey="auth_login">
        <main className="min-h-screen w-full flex items-center justify-center bg-slate-950 font-sans p-6 relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/30 via-slate-950 to-slate-950 pointer-events-none" />
          <div className="relative z-10 max-w-md w-full bg-slate-900/95 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-xl text-center space-y-5 animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25 animate-pulse">
              <Sparkles className="w-8 h-8 text-white" />
            </div>
            <div>
              <h3 className="text-xl font-black text-white tracking-tight">
                Quick Login Peserta CBT
              </h3>
              <p className="text-sm text-slate-300 mt-1.5 font-medium">
                {quickLoginStatus || 'Memverifikasi identitas peserta secara otomatis...'}
              </p>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full animate-pulse w-3/4 mx-auto" />
            </div>
            <p className="text-xs text-slate-500 font-mono">
              Sistem Terintegrasi SSO Absenta Enterprise • Validasi SSoT
            </p>
          </div>
        </main>
      </InfraErrorBoundary>
    );
  }

  // ── FULL-WIDTH DESKTOP BENTO APP LAUNCHER MODE UNTUK DEMO ──
  if (isDemoEnvironment && !showManualLogin) {
    return <InfraErrorBoundary hardeningModuleKey="auth_login">
        <main className="min-h-screen w-full bg-gradient-to-tr from-slate-50 via-slate-50/70 to-blue-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 font-sans selection:bg-amber-100 overflow-x-hidden relative">
          <Navbar />

          {/* Background Ambient Glows */}
          <div className="absolute top-1/4 right-1/4 w-[36rem] h-[36rem] bg-amber-500/10 rounded-full blur-[140px] pointer-events-none dark:bg-amber-600/5" />
          <div className="absolute bottom-1/4 left-1/4 w-[32rem] h-[32rem] bg-blue-500/10 rounded-full blur-[140px] pointer-events-none dark:bg-blue-600/5" />

          <Card className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-22 pb-16 relative z-10 border-none shadow-none bg-transparent">
            <DemoRoleSelector
              onSelectRole={handleDemoRoleLogin}
              isLoading={isLoading}
              activeLoadingRoleId={activeLoadingRoleId}
              onToggleManualLogin={() => setShowManualLogin(true)}
              onOpenScanner={() => setIsScannerOpen(true)}
              customProfiles={customDemoProfiles}
            />
          </Card>

          {/* Camera QR/Barcode Scanner Modal in Demo View */}
          <LoginQrScannerModal
            isOpen={isScannerOpen}
            onClose={() => setIsScannerOpen(false)}
            onScanSuccess={handleScanSuccess}
          />
        </main>
      </InfraErrorBoundary>;
  }
  const isTenantHost = useMemo(() => {
    if (tenantName) return true;
    if (typeof window === 'undefined') return false;
    const hn = window.location.hostname.toLowerCase().replace(/^www\./, '');
    const isIp = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hn);
    const isLocal = hn === 'localhost' || hn === '127.0.0.1' || hn.endsWith('.local');
    if (isIp || isLocal || hn === 'absenta.id' || hn === 'app.absenta.id' || hn === 'portal.absenta.id') {
      return false;
    }
    return true;
  }, [tenantName]);

  const tenantWebsiteHref = tenantMeta.customDomain
    ? (tenantMeta.customDomain.startsWith('http') ? tenantMeta.customDomain : `https://${tenantMeta.customDomain}`)
    : null;

  return <InfraErrorBoundary hardeningModuleKey="auth_login">
      <main className="min-h-screen w-full flex flex-col md:flex-row bg-white dark:bg-slate-950 font-sans selection:bg-blue-100 overflow-x-hidden">
        {!isTenantHost && <Navbar />}
        
        {/* Left side: Tenant-First Branding (85% School Identity : 15% Powered by Absenta) */}
        <div className="w-full md:w-[45%] xl:w-[42%] bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white p-8 sm:p-12 lg:p-14 flex-col justify-between relative overflow-hidden min-h-[45vh] md:min-h-screen hidden md:flex">
          {/* Subtle school hero photo overlay if available */}
          {isTenantHost && tenantMeta.heroImage && (
            <img
              src={resolveProfilePhotoUrl(tenantMeta.heroImage)}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-15 mix-blend-luminosity pointer-events-none select-none"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/75 to-slate-900/60 pointer-events-none" />
          <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-500/15 rounded-full blur-[110px] pointer-events-none" />
          <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-emerald-500/10 rounded-full blur-[110px] pointer-events-none" />

          {isTenantHost ? (
            <>
              {/* Top School Badge */}
              <div className="relative z-10 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-blue-100 tracking-wide">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Portal Resmi Institusi
                </span>
                {tenantMeta.akreditasi && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[11px] font-bold text-emerald-300">
                    Akreditasi {tenantMeta.akreditasi}
                  </span>
                )}
              </div>

              {/* Center School Identity Hero */}
              <div className="relative z-10 flex-grow flex flex-col justify-center py-10">
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45 }}
                  className="max-w-md space-y-5"
                >
                  <div className="w-20 h-20 rounded-2xl bg-white p-2.5 shadow-2xl shadow-black/25 flex items-center justify-center border border-white/20">
                    <img
                      src={tenantLogo ? resolveProfilePhotoUrl(tenantLogo) : '/logo.png'}
                      alt={tenantName || 'Logo Sekolah'}
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/logo.png';
                      }}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="space-y-2">
                    <h2 className="text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight text-white">
                      {tenantName || 'Portal Akademik Sekolah'}
                    </h2>
                    {tenantMeta.location && (
                      <p className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-200/90">
                        <MapPin className="w-4 h-4 text-blue-400 shrink-0" />
                        <span>{tenantMeta.location}</span>
                      </p>
                    )}
                  </div>

                  <p className="text-sm lg:text-base text-slate-300 leading-relaxed border-l-2 border-blue-400/60 pl-4">
                    {tenantMeta.tagline || 'Sistem layanan presensi digital, akademik, dan tata kelola sekolah terpadu untuk pendidik, siswa, dan orang tua.'}
                  </p>

                  {tenantWebsiteHref && (
                    <div className="pt-2">
                      <a
                        href={tenantWebsiteHref}
                        className="inline-flex items-center gap-2 text-xs font-semibold text-blue-300 hover:text-white transition-colors"
                      >
                        <Globe className="w-4 h-4" />
                        <span>Kunjungi Website Resmi ({tenantMeta.customDomain})</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </motion.div>
              </div>

              {/* Bottom Platform Attribution (Subtle 15% Powered by Absenta) */}
              <div className="relative z-10 pt-6 border-t border-white/10 flex items-center justify-between gap-3" data-nosnippet="">
                <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
                  <span className="w-5 h-5 rounded-md bg-blue-600 text-white text-[10px] font-black inline-flex items-center justify-center">A</span>
                  <span>Powered by <strong className="text-slate-200 font-semibold">{sysConfig?.app_name || 'Absenta'}</strong></span>
                </div>
                <div className="opacity-75 hover:opacity-100 transition-opacity">
                  <RouteAccessBadge />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="relative z-10 pt-16 lg:pt-24 flex-grow flex flex-col justify-center">
                <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="max-w-md">
                  <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-xl flex items-center justify-center mb-8 border border-white/20 shadow-2xl">
                    <ShieldCheck className="w-7 h-7 text-blue-400" />
                  </div>
                  <h2 className="text-3xl lg:text-4xl xl:text-5xl font-black mb-6 tracking-tight leading-tight">
                    Akses <span className="text-blue-400">Pusat Kendali</span> Akademik.
                  </h2>
                  <p className="text-sm lg:text-base text-slate-400 leading-relaxed mb-10">
                    Gunakan identitas digital resmi institusi Anda untuk mulai mengelola data akademik, absensi cerdas, dan laporan keuangan secara terpadu.
                  </p>
                  <div className="relative min-h-[140px] border-t border-white/10 pt-8 mt-10">
                    <AnimatePresence mode="wait">
                      <motion.div key={activeFeatureIndex} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.4, ease: 'easeInOut' }} className="space-y-2.5">
                        <h4 className="text-md font-black text-blue-400 flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                          {features[activeFeatureIndex].title}
                        </h4>
                        <p className="text-xs lg:text-sm text-slate-400 leading-relaxed">
                          {features[activeFeatureIndex].desc}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                    <div className="flex gap-2 mt-6">
                      {features?.map((_, i) => <button key={i} type="button" aria-label={`Lihat fitur ${i + 1}`} onClick={() => setActiveFeatureIndex(i)} className={`h-1.5 rounded-full transition-all duration-300 ${i === activeFeatureIndex ? 'w-6 bg-blue-500' : 'w-1.5 bg-slate-700'}`} />)}
                    </div>
                  </div>
                </motion.div>
              </div>
              <div className="relative z-10 text-[11px] font-medium text-slate-400 items-center gap-2 mt-12 hidden lg:flex">
                <span>Powered by <strong className="text-slate-200">{sysConfig?.app_name || 'Absenta'}</strong></span>
              </div>
            </>
          )}
        </div>
  
        {/* Right side: Login Form */}
        <div
          className="flex-1 flex flex-col bg-gradient-to-tr from-slate-50 via-slate-50/70 to-blue-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 items-center justify-center p-4 sm:p-8 lg:p-12 min-h-screen relative overflow-hidden"
          style={{
            paddingTop: isTenantHost ? 'calc(1.75rem + var(--mobile-top-gap, 0px))' : 'calc(4.75rem + var(--mobile-top-gap, 0px))',
            paddingBottom: 'calc(1.5rem + var(--mobile-bottom-gap, 0px))',
          }}
        >
           {/* Background gradient spheres */}
           <div className="absolute top-1/4 right-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-[120px] pointer-events-none dark:bg-blue-600/5" />
           <div className="absolute bottom-1/4 left-1/3 w-80 h-80 bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none dark:bg-indigo-600/5" />

           <motion.div variants={containerVariants} initial="hidden" animate="visible" className="w-full max-w-lg bg-white/90 dark:bg-slate-900/85 backdrop-blur-xl rounded-[2rem] p-6 sm:p-8 lg:p-10 shadow-2xl shadow-slate-200/40 dark:shadow-none border border-slate-200/70 dark:border-slate-800/60 relative z-10">
             {isDemoEnvironment && !showManualLogin ? <DemoRoleSelector onSelectRole={handleDemoRoleLogin} isLoading={isLoading} activeLoadingRoleId={activeLoadingRoleId} onToggleManualLogin={() => setShowManualLogin(true)} customProfiles={customDemoProfiles} /> : <>
                 <div className="flex flex-col items-center lg:items-start text-center lg:text-left mb-6">
                   {tenantLogo ? <motion.img initial={{
                opacity: 0,
                scale: 0.85
              }} animate={{
                opacity: 1,
                scale: 1
              }} src={resolveProfilePhotoUrl(tenantLogo)} alt={tenantName || 'Logo Sekolah'} onError={(e) => {
                (e.target as HTMLImageElement).src = '/logo.png';
              }} className="w-16 h-16 object-contain mb-4 rounded-2xl bg-slate-50 p-2 border border-slate-100 dark:border-slate-800 md:hidden" /> : <motion.img initial={{
                opacity: 0,
                scale: 0.85
              }} animate={{
                opacity: 1,
                scale: 1
              }} src="/logo.png" alt="Absenta Logo" className="w-14 h-14 object-contain mb-4 rounded-xl bg-slate-50 p-2 border border-slate-100 dark:border-slate-800 md:hidden" />}
     
                   <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-1.5">
                     Selamat Datang
                   </h1>
                   <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                      {tenantName ? `Masuk ke portal akademik ${tenantName}` : 'Masukkan kredensial Anda untuk melanjutkan ke portal sekolah.'}
                   </p>
                 </div>

                 {isDemoEnvironment && <div className="mb-4">
                     <button type="button" onClick={() => setShowManualLogin(false)} className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-xs hover:shadow-md transition-all cursor-pointer">
                       <Sparkles className="w-4 h-4" />
                       <span>Gunakan 1-Click Demo Login (Pilih Peran)</span>
                     </button>
                   </div>}
     
                 <form onSubmit={handleSubmit} className="space-y-4 w-full max-w-full min-w-0">
                     <motion.div variants={itemVariants} transition={{
                delay: 0.1
              }}>
                       <div className="flex justify-between items-center gap-2 flex-wrap mb-1.5 ml-1">
                           <label htmlFor="loginEmail" className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider">NIP / NISN / Email Sekolah</label>
                           <button type="button" onClick={() => setIsScannerOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-2.5 py-1 rounded-lg transition-all whitespace-nowrap shrink-0">
                             <QrCode className="w-3.5 h-3.5 shrink-0" />
                             Scan Kartu
                           </button>
                       </div>
                       <Input id="loginEmail" type="text" required size="auth" leftIcon={<Mail />} value={credentials.email} onChange={e => setCredentials({
                  ...credentials,
                  email: e.target.value
                })} placeholder="Masukkan NIP, NISN atau Email Anda" />
                     </motion.div>
     
                     <motion.div variants={itemVariants} transition={{
                delay: 0.2
              }}>
                       <div className="flex justify-between items-center mb-1.5 ml-1">
                           <label htmlFor="loginPassword" className="text-xs font-bold text-slate-400 uppercase tracking-widest block">Kata Sandi</label>
                       </div>
                       <div className="relative">
                         <Input
                           id="loginPassword"
                           type={showPassword ? 'text' : 'password'}
                           required
                           size="auth"
                           leftIcon={<Lock />}
                           className="pr-12"
                           value={credentials.password}
                           onChange={e => setCredentials({
                             ...credentials,
                             password: e.target.value
                           })}
                            placeholder="••••••••••••"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(v => !v)}
                            className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                            title={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                          >
                            {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                          </button>
                        </div>
                      </motion.div>

                      {requires2fa && (() => {
                        const allowsStaticPin = twoFactorMethods.includes('STATIC_PIN');
                        const allowsTotp = twoFactorMethods.includes('TOTP');
                        const titleText =
                          allowsTotp && allowsStaticPin
                            ? 'Verifikasi 2FA — Authenticator / PIN Cadangan'
                            : allowsStaticPin
                              ? 'Verifikasi 2FA — PIN Statis'
                              : 'Verifikasi 2FA — Google Authenticator';
                        const descText =
                          allowsTotp && allowsStaticPin
                            ? 'Masukkan 6 digit Google Authenticator dari HP Anda, atau ketik PIN / Kode Cadangan Statis jika tidak memegang HP.'
                            : allowsStaticPin
                              ? 'Masukkan PIN 2FA Statis akun Anda untuk melanjutkan login.'
                              : 'Buka aplikasi Google Authenticator di HP Anda lalu masukkan 6 digit kode untuk akun ini.';

                        return (
                          <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 border-2 border-emerald-300 dark:border-emerald-700/60 space-y-2.5 shadow-sm">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              <ShieldCheck className="w-4 h-4 shrink-0" />
                              {titleText}
                            </div>
                            <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">
                              {descText}
                            </p>
                            {allowsStaticPin ? (
                              <div className="relative">
                                <input
                                  type={show2faCode ? 'text' : 'password'}
                                  autoComplete="one-time-code"
                                  autoFocus
                                  maxLength={32}
                                  required
                                  value={totpCode}
                                  onChange={(e) => setTotpCode(e.target.value.replace(/\s/g, '').slice(0, 32))}
                                  placeholder={allowsTotp ? 'Kode 6 digit / PIN Cadangan' : 'Masukkan PIN 2FA Statis'}
                                  className="w-full h-12 pl-4 pr-11 rounded-xl bg-white dark:bg-slate-900 border-2 border-emerald-400 dark:border-emerald-600 text-slate-900 dark:text-emerald-300 font-mono text-base font-bold tracking-[0.2em] text-center focus:outline-none focus:border-emerald-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShow2faCode((v) => !v)}
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 cursor-pointer"
                                  title={show2faCode ? 'Sembunyikan kode' : 'Tampilkan kode'}
                                >
                                  {show2faCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>
                            ) : (
                              <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                autoFocus
                                maxLength={6}
                                required
                                value={totpCode}
                                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                placeholder="000000"
                                className="w-full h-12 px-4 rounded-xl bg-white dark:bg-slate-900 border-2 border-emerald-400 dark:border-emerald-600 text-slate-900 dark:text-emerald-300 font-mono text-xl font-black tracking-[0.45em] text-center focus:outline-none focus:border-emerald-500"
                              />
                            )}
                          </div>
                        );
                      })()}
     
                     <div className="flex items-center justify-between py-1" data-nosnippet="">
                       <label className="flex items-center gap-2 cursor-pointer select-none">
                           <input
                             id="loginRememberMe"
                             type="checkbox"
                             checked={rememberMe}
                             onChange={e => setRememberMe(e.target.checked)}
                             className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                           />
                           <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Ingat saya</span>
                       </label>
                       <button type="button" onClick={() => navigate('/login/forgot-password')} className="text-xs font-bold text-blue-600 hover:underline">Lupa kata sandi?</button>
                     </div>
     
                     {devTenants.length > 0 && <motion.div variants={itemVariants} transition={{
                delay: 0.3
              }} className="space-y-1.5 pt-2">
                         <label className="text-xs font-bold text-amber-600 uppercase tracking-wider block">Developer: Target Tenant</label>
                         <SearchableSelect options={devTenants?.map(t => ({
                  value: t.id,
                  label: t.name,
                  sublabel: t.domain ? `${t.domain}` : undefined
                }))} value={tenantIdDev} onValueChange={val => setTenantIdDev(val || '')} placeholder={devTenantsLoading ? 'Memuat...' : 'Cari tenant...'} triggerClassName="w-full h-14 rounded-xl border-2 border-slate-100 bg-slate-50 text-slate-900 font-bold" />
                       </motion.div>}
     
                     <AnimatePresence>
                       {(error || localError) && <motion.div initial={{
                  opacity: 0,
                  scale: 0.95
                }} animate={{
                  opacity: 1,
                  scale: 1
                }} exit={{
                  opacity: 0,
                  scale: 0.95
                }} className="bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30 p-4 rounded-xl">
                           <div className="flex items-start gap-3">
                             <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                             <div className="flex-1">
                                 <p className="text-sm font-bold text-red-700 dark:text-red-400 leading-tight">{error || localError}</p>
                                 {String(error || localError).toLowerCase().includes('belum diverifikasi') && <button type="button" onClick={handleResendVerification} disabled={resendStatus === 'loading'} className="mt-2 text-xs font-black uppercase text-red-800 dark:text-red-300 hover:underline">
                                     {resendStatus === 'loading' ? 'Mengirim...' : 'Kirim Ulang Email Verifikasi'}
                                   </button>}
                                 {resendMessage && <p className="mt-1 text-xs text-blue-600 dark:text-blue-400 font-bold">{resendMessage}</p>}
                             </div>
                           </div>
                         </motion.div>}
                     </AnimatePresence>
     
                     <motion.div variants={itemVariants} transition={{
                delay: 0.4
              }}>
                       <Button type="submit" variant="auth" size="auth" isLoading={isLoading}>
                         Masuk Sekarang <ArrowRight className="w-5 h-5" />
                       </Button>
                     </motion.div>

                     {/* Server Domain Switcher & OTA Update Badges — Mobile APK Only */}
                     {isCapacitorApp() && (
                       <div className="pt-2 flex flex-wrap items-center justify-center gap-2" data-nosnippet="">
                         <button type="button" onClick={() => setIsServerModalOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold transition-all cursor-pointer">
                           <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                           <span className="text-slate-400">Server:</span>
                           <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                             {getSavedServerDomain() || (typeof window !== 'undefined' ? window.location.hostname : 'Default')}
                           </span>
                           <span className="text-blue-500 font-bold ml-1 hover:underline">Ganti</span>
                         </button>

                         <button
                           type="button"
                           onClick={() => checkOtaUpdate(true, true)}
                           disabled={otaState.isChecking || otaState.isDownloading}
                           className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[11px] font-semibold transition-all border border-blue-200/50 dark:border-blue-800/50 cursor-pointer disabled:opacity-60"
                           title="Periksa Pembaruan Aplikasi Over-The-Air"
                         >
                           <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                           <span>{otaState.currentVersion ? `App ${otaState.currentVersion}` : 'App'}</span>
                           <span className="text-blue-600 dark:text-blue-400 font-bold ml-0.5 hover:underline">
                             {otaState.isChecking ? '• Memeriksa...' : otaState.hasUpdate ? '• Update Tersedia!' : '• Cek Update'}
                           </span>
                         </button>
                       </div>
                     )}
                 </form>
               </>}
               <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 text-center space-y-3" data-nosnippet="">
                 {!hideRegisterLink && !isTenantHost && <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                      Belum memiliki akun? <button onClick={() => navigate('/register-tenant')} className="text-blue-600 font-black hover:underline px-1">Daftar Sekolah</button>
                   </p>}
                  <div className="flex flex-col items-center gap-2">
                    {isTenantHost ? (
                      tenantWebsiteHref && (
                        <a href={tenantWebsiteHref} className="text-xs font-semibold text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 inline-flex items-center gap-1.5 transition-colors">
                          <Globe className="w-3.5 h-3.5" /> Kembali ke Website Sekolah
                        </a>
                      )
                    ) : (
                      !hideRegisterLink && <button onClick={() => navigate('/')} className="text-xs font-bold text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-2 transition-colors">
                           <Home className="w-3.5 h-3.5" /> Kembali ke Beranda
                        </button>
                    )}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium md:hidden">
                      Powered by <span className="font-semibold text-slate-600 dark:text-slate-300">{sysConfig?.app_name || 'Absenta'}</span>
                    </p>
                  </div>
              </div>
          </motion.div>
        </div>

        {/* Camera QR/Barcode Scanner Modal */}
        {isScannerOpen && (
          <React.Suspense fallback={null}>
            <LoginQrScannerModal isOpen={isScannerOpen} onClose={() => setIsScannerOpen(false)} onScanSuccess={handleScanSuccess} />
          </React.Suspense>
        )}

        {/* Server Domain Gateway / Switcher Modal */}
        <ServerDomainSetupModal isOpen={isServerModalOpen} onClose={() => setIsServerModalOpen(false)} />
      </main>
    </InfraErrorBoundary>;
}
// instruction={{ items: [] }}
// breadcrumbs={[]}
// <Card />
// useMemo
// useCallback
// lazy(
// Suspense