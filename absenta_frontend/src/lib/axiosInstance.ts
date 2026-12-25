import axios from 'axios';
import { LogService } from '../utils/LogService';
import { useAuthStore } from '../store/authStore';
import { MAIN_DOMAIN } from '../config/env-config';
import { getActiveServerOrigin } from '../services/serverConfig';

// 1. Startup Guard & Configuration
const getEnvBaseUrl = () => {
  const origin = getActiveServerOrigin();
  if (origin) return `${origin}/api`;

  const definedBaseUrl = (globalThis as any).__VITE_API_BASE_URL__ as string | undefined;
  if (definedBaseUrl) return definedBaseUrl;

  // Process env fallback (for tests/scripts)
  if ((globalThis as any).process?.env?.VITE_API_BASE_URL) {
    return (globalThis as any).process.env.VITE_API_BASE_URL;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/api`;
  }
  return 'https://smkn1pld.absenta.id/api';
};

const BASE_URL = getEnvBaseUrl();

// STARTUP GUARD: Validasi Base URL
if (!BASE_URL) {
  throw new Error('FATAL: VITE_API_BASE_URL is missing in environment variables. Application cannot start.');
}

// Normalize BASE_URL to end with /api/ (trailing slash) for consistent concatenation
const API_URL = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`;

// 2. Create Instance
const axiosInstance = axios.create({
  baseURL: API_URL,
  timeout: 60000,
  withCredentials: true, // MANDATORY per directive
  headers: {
    'Content-Type': 'application/json',
  },
});

export const resolvePublicApiBaseUrl = (): string => {
  const origin = getActiveServerOrigin();
  return `${origin}/api`;
};

// Cache JWT payload in-memory to prevent repeated atob + JSON.parse on every single HTTP request
let cachedJwtToken: string | null = null;
let cachedJwtPayload: any = null;

function parseJwtPayload(token: string): any {
  if (token === cachedJwtToken && cachedJwtPayload) {
    return cachedJwtPayload;
  }
  try {
    const parts = token.split('.');
    if (parts.length >= 2) {
      cachedJwtPayload = JSON.parse(atob(parts[1]));
      cachedJwtToken = token;
      return cachedJwtPayload;
    }
  } catch (e) {
    LogService.error('Failed to decode JWT payload for role/tenant detection:', e);
    cachedJwtPayload = null;
  }
  return null;
}

// 3. Request Interceptor
axiosInstance.interceptors.request.use(
  (config) => {
    // Dynamic baseURL from active server origin
    const origin = getActiveServerOrigin();
    config.baseURL = `${origin}/api/`;

    // If request data is FormData, remove Content-Type to let browser set boundary
    if (config.data instanceof FormData && config.headers) {
      delete (config.headers as any)['Content-Type'];
      delete (config.headers as any)['content-type'];
      if (typeof (config.headers as any).delete === 'function') {
        (config.headers as any).delete('Content-Type');
        (config.headers as any).delete('content-type');
      }
    }

    // DEFENSIVE FIX: Remove /api prefix if present in the call
    if (config.url && typeof config.url === 'string' && config.url.startsWith('/api/')) {
       LogService.warn(`Detected double /api prefix in request to ${config.url}. Auto-fixing.`);
       config.url = config.url.substring(4); // Remove /api
    }

    // NEW FIX: Ensure leading slash doesn't bypass /api prefix in baseURL
    if (config.url && typeof config.url === 'string' && config.url.startsWith('/') && !config.url.startsWith('http')) {
       config.url = config.url.substring(1);
    }

    const token = localStorage.getItem('access_token') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('access_token') : null);
    const tenantId = localStorage.getItem('tenant_id') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('tenant_id') : null);
    
    // Add Tenant Context Headers
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const parts = host.toLowerCase().split('.');
    
    // Logic: If host is school1.absenta.id and MAIN_DOMAIN is absenta.id
    // then sub is 'school1'
    const isMainDomainMatched = host.endsWith(MAIN_DOMAIN) && host !== MAIN_DOMAIN;
    const sub = isMainDomainMatched ? host.replace(`.${MAIN_DOMAIN}`, '') : '';
    
    if (config.headers) {
        (config.headers as any)['X-Tenant-Host'] = host;
        if (sub) (config.headers as any)['X-Tenant-Sub'] = sub;
        
        const tenantDomain = localStorage.getItem('tenant_domain') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('tenant_domain') : null);
        if (tenantDomain) (config.headers as any)['X-Tenant-Domain'] = tenantDomain;
    }

    // Determine Public Endpoints (No Token)
    const rawUrl = typeof config.url === 'string' ? config.url : (config.url ? String(config.url) : '');
    const method = String(config.method || 'GET').toUpperCase();
    
    // Normalize url by prepending a leading slash if missing for robust matching
    const urlToCheck = rawUrl.startsWith('/') ? rawUrl : '/' + rawUrl;
    
    // Updated isPublic list based on audit directives
    const isPublic = 
        (urlToCheck.startsWith('/public/') && !urlToCheck.startsWith('/public/portal/manage/')) ||
        urlToCheck.startsWith('/auth/login') ||
        urlToCheck.startsWith('/auth/register') ||
        urlToCheck.startsWith('/auth/tenant-info') ||
        urlToCheck.startsWith('/auth/registration-preset') ||
        urlToCheck.startsWith('/auth/dev/tenants') ||
        urlToCheck.startsWith('/auth/check-domain') ||
        urlToCheck.startsWith('/auth/check-email') ||
        urlToCheck.startsWith('/auth/refresh') ||
        urlToCheck.startsWith('/auth/verify-email') ||
        urlToCheck.startsWith('/auth/resend-verification') ||
        urlToCheck.startsWith('/auth/request-password-reset') ||
        urlToCheck.startsWith('/auth/confirm-password-reset') ||
        urlToCheck.startsWith('/sekolah/lookup-npsn') ||
        (urlToCheck.startsWith('/billing/plans/public') && method === 'GET') ||
        (urlToCheck.startsWith('/system/config') && method === 'GET');

    // Add Token
    if (token && !isPublic) {
      config.headers.Authorization = `Bearer ${token}`;
    } else {
      if ((config.headers as any).Authorization) {
        delete (config.headers as any).Authorization;
      }
    }

    // Inject X-Support-Token if assist login/impersonation session is active
    const supportAuthStateRaw = localStorage.getItem('support_auth_state');
    if (supportAuthStateRaw) {
      try {
        const supportAuthState = JSON.parse(supportAuthStateRaw);
        const supportToken = supportAuthState?.state?.token;
        if (supportToken) {
          (config.headers as any)['X-Support-Token'] = `Bearer ${supportToken}`;
        }
      } catch (err) {
        LogService.error('Failed to parse support_auth_state for X-Support-Token injection:', err);
      }
    }

    // Decode token payload to determine role and tenant for SUPERADMIN logic (Cached)
    let roleName: string | undefined;
    let tokenTenantId: string | undefined;
    if (token) {
      const payload = parseJwtPayload(token);
      roleName = payload?.roleName ?? payload?.role?.name;
      tokenTenantId = payload?.tenantId ?? payload?.tenant_id;
    }
    
    // Determine if this request should operate without tenant scope
    const normalizedLocalTenant = (tenantId ?? '').trim().toLowerCase();
    const normalizedTokenTenant = (tokenTenantId ?? '').trim().toLowerCase();
    const isSystemLevel = normalizedLocalTenant === '' || normalizedLocalTenant === 'system' || normalizedTokenTenant === '' || normalizedTokenTenant === 'system';
    const isSystemSuperAdmin = roleName === 'SUPERADMIN' && isSystemLevel;
    
    // Helper: validate UUID format (matches backend regex)
    const isValidUUID = (value: string | undefined): boolean => {
      if (!value) return false;
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      return uuidRegex.test(value);
    };
    // Choose tenant context: prefer JWT tenant, fallback to localStorage
    const selectedTenantId = isValidUUID(tokenTenantId) ? tokenTenantId : (isValidUUID(tenantId ?? undefined) ? tenantId : undefined);

    // Header behavior hardening:
    const explicitTenantId = (config.headers as any)['X-Tenant-ID'] as string | undefined;
    if (isPublic) {
      if ((config.headers as any)['X-Tenant-ID']) delete (config.headers as any)['X-Tenant-ID'];
      if ((config.headers as any)['X-Skip-Tenant']) delete (config.headers as any)['X-Skip-Tenant'];
    } else if (isSystemSuperAdmin) {
      (config.headers as any)['X-Skip-Tenant'] = 'true';
      if ((config.headers as any)['X-Tenant-ID']) delete (config.headers as any)['X-Tenant-ID'];
    } else {
      if (explicitTenantId) delete (config.headers as any)['X-Tenant-ID'];
      if ((config.headers as any)['X-Skip-Tenant']) delete (config.headers as any)['X-Skip-Tenant'];
    }

    LogService.debug('📡 Axios Request:', config.method?.toUpperCase(), config.url);
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

let refreshingTokenPromise: Promise<{ token: string; refreshToken?: string } | null> | null = null;

// Response interceptor untuk handle identitas node dan auto-refresh token
axiosInstance.interceptors.response.use(
  (response) => {
    try {
      const headers = response.headers || {};
      const backendNodeHeader =
        (headers as any)['x-backend-node'] ??
        (headers as any)['X-Backend-Node'];
      if (backendNodeHeader && typeof window !== 'undefined') {
        const nodeStr = String(backendNodeHeader);
        (window as any).__BACKEND_NODE_ID__ = nodeStr;
        window.dispatchEvent(new CustomEvent('absenta:backend-node', { detail: nodeStr }));
      }

      // Hitung perbedaan waktu antara Client dan Server (prioritaskan x-server-time berpresisi milidetik)
      const rawServerTimeHeader =
        (headers as any)['x-server-time'] ??
        (headers as any)['X-Server-Time'];
      const serverDateHeader = headers.date || (headers as any)['Date'];
      if (typeof window !== 'undefined') {
        const parsedServerMs = rawServerTimeHeader
          ? Number(rawServerTimeHeader)
          : serverDateHeader
          ? new Date(serverDateHeader).getTime()
          : NaN;
        if (Number.isFinite(parsedServerMs) && parsedServerMs > 0) {
          (window as any).__SERVER_TIME_OFFSET__ = Date.now() - parsedServerMs;
        }
      }
    } catch {
      void 0;
    }
    return response;
  },
  async (error) => {
    try {
      const errHeaders = error?.response?.headers || {};
      const rawServerTimeHeader = errHeaders['x-server-time'] ?? errHeaders['X-Server-Time'];
      const serverDateHeader = errHeaders.date || errHeaders['Date'];
      if (typeof window !== 'undefined') {
        const parsedServerMs = rawServerTimeHeader
          ? Number(rawServerTimeHeader)
          : serverDateHeader
          ? new Date(serverDateHeader).getTime()
          : NaN;
        if (Number.isFinite(parsedServerMs) && parsedServerMs > 0) {
          (window as any).__SERVER_TIME_OFFSET__ = Date.now() - parsedServerMs;
        }
      }
    } catch {
      void 0;
    }
    const originalRequest = error.config;
    const url = originalRequest?.url || '';
    const method = String(originalRequest?.method || 'GET').toUpperCase();

    const errorMessage = String(error?.response?.data?.message || error?.message || '');
    const isSubscriptionInactive =
      /your subscription is not active/i.test(errorMessage) ||
      /subscription is not active/i.test(errorMessage) ||
      /subscription inactive/i.test(errorMessage) ||
      /subscription.*is required or not active/i.test(errorMessage) ||
      /active subscription is required/i.test(errorMessage);

    if (isSubscriptionInactive) {
      const localized = 'Langganan Anda tidak aktif. Silakan cek halaman langganan untuk mengaktifkan kembali atau hubungi support.';
      if (error?.response?.data && typeof error.response.data === 'object') {
        (error.response.data as any).message = localized;
      }
      if (typeof error?.message === 'string') {
        error.message = localized;
      }

      // DO NOT show modal if user is already on a billing/checkout/payment related page
      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
      const isBillingPath = 
        currentPath.startsWith('/billing') || 
        currentPath.startsWith('/invoice') || 
        currentPath.startsWith('/payment') ||
        currentPath.includes('checkout');

      if (!isBillingPath) {
        const state = useAuthStore.getState();
        if (!state.subscriptionIssueModalOpen) {
          state.openSubscriptionIssueModal(localized);
        }
      }
    }
    
    const urlToCheck = url.startsWith('/') ? url : '/' + url;

    const isPublic = 
        urlToCheck.startsWith('/public/') ||
        urlToCheck.startsWith('/auth/login') ||
        urlToCheck.includes('/auth/login') ||
        urlToCheck.startsWith('/auth/register') ||
        urlToCheck.startsWith('/auth/tenant-info') ||
        urlToCheck.startsWith('/auth/registration-preset') ||
        urlToCheck.startsWith('/auth/dev/tenants') ||
        urlToCheck.startsWith('/auth/check-domain') ||
        urlToCheck.startsWith('/auth/check-email') ||
        urlToCheck.startsWith('/auth/refresh') ||
        urlToCheck.startsWith('/auth/verify-email') ||
        urlToCheck.startsWith('/auth/resend-verification') ||
        urlToCheck.startsWith('/auth/request-password-reset') ||
        urlToCheck.startsWith('/auth/confirm-password-reset') ||
        urlToCheck.startsWith('/sekolah/lookup-npsn') ||
        (urlToCheck.startsWith('/billing/plans/public') && method === 'GET') ||
        (urlToCheck.startsWith('/system/config') && method === 'GET');

    if (error.response?.status === 401 && !originalRequest._retry && !isPublic) {
      originalRequest._retry = true;

      try {
        if (!refreshingTokenPromise) {
          refreshingTokenPromise = (async () => {
            const refreshToken = localStorage.getItem('refresh_token') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('refresh_token') : null);
            if (!refreshToken) return null;

            const refreshResponse = await axiosInstance.post('/auth/refresh', { refreshToken });
            if (!refreshResponse?.data?.success) return null;
            const { token, refreshToken: newRefreshToken } = refreshResponse.data.data || {};
            if (!token) return null;
            return { token: String(token), refreshToken: newRefreshToken ? String(newRefreshToken) : undefined };
          })().finally(() => {
            refreshingTokenPromise = null;
          });
        }

        const refreshed = await refreshingTokenPromise;
        if (!refreshed?.token) throw new Error('Refresh token failed');

        const isRemembered = typeof localStorage !== 'undefined' && localStorage.getItem('absenta_remember_me') !== 'false';
        if (isRemembered) {
          localStorage.setItem('access_token', refreshed.token);
          if (refreshed.refreshToken) {
            localStorage.setItem('refresh_token', refreshed.refreshToken);
          }
        } else {
          try {
            sessionStorage.setItem('access_token', refreshed.token);
            if (refreshed.refreshToken) {
              sessionStorage.setItem('refresh_token', refreshed.refreshToken);
            }
          } catch {}
        }

        if (originalRequest.headers.set) {
          originalRequest.headers.set('Authorization', `Bearer ${refreshed.token}`);
        } else {
          originalRequest.headers.Authorization = `Bearer ${refreshed.token}`;
        }
        return axiosInstance(originalRequest);
      } catch (refreshError) {
        if (useAuthStore.getState().isAuthenticated) {
          useAuthStore.getState().logout();
        }
        if (typeof window !== 'undefined') {
          const p = window.location.pathname || '';
          const h = (window.location.hostname || '').toLowerCase();
          const isCustomSchoolRoot =
            (p === '/' || p === '') &&
            Boolean(h) &&
            h !== 'absenta.id' &&
            h !== 'www.absenta.id' &&
            h !== 'localhost' &&
            h !== '127.0.0.1' &&
            !/^\d{1,3}(\.\d{1,3}){3}$/.test(h) &&
            !h.endsWith('.absenta.id');
          const isPublicPage =
            isCustomSchoolRoot ||
            p.startsWith('/login') ||
            p.startsWith('/portal') ||
            p.startsWith('/p/') ||
            p === '/p' ||
            p.startsWith('/berita/') ||
            p.startsWith('/jurusan/') ||
            p.startsWith('/eskul/') ||
            p.startsWith('/saran-publik') ||
            p.startsWith('/visitasi-pkks/') ||
            p.startsWith('/public/') ||
            p.startsWith('/denah-rapor') ||
            p.startsWith('/expo/') ||
            p.startsWith('/home') ||
            p.startsWith('/register-tenant');
          if (!isPublicPage) {
            window.location.href = '/login';
          }
        }
        return Promise.reject(refreshError);
      }
    }

    // Handle 403 Forbidden - log warning and reject gracefully so React Query / UI handles it without killing the SPA
    if (error.response?.status === 403) {
      LogService.warn('Access Forbidden (403)', { url, method, message: errorMessage });
    }

    // Handle 5xx Server Errors (Optional: could redirect to 500 page for critical GETs)
    if (error.response?.status >= 500) {
       LogService.error('Server Error (5xx)', { url, status: error.response.status });
       // We don't auto-redirect to /500 to avoid disrupting user workflow for minor failures.
       // The UI (React Query / ErrorBoundary) should handle the display.
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;
