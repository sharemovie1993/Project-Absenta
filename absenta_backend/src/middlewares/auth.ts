import { UserPayload } from '../types/fastify';
import { isSystemSuperAdmin } from '../utils/rbac';
import { appendLog } from '../utils/logger';
import { tenantSecurityService } from '../modules/activity/services/tenant-security.service';

// List of endpoints that don't require authentication
const PUBLIC_ENDPOINTS = [
  '/health',
  '/api/health',
  '/api/cluster/health',
  // Auth endpoints
  '/auth/login', '/auth/register', '/auth/refresh', '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/request-password-reset', '/auth/confirm-password-reset',
  '/api/auth/login', '/api/auth/register', '/api/auth/refresh', '/api/auth/verify-email', '/api/auth/resend-verification',
  '/api/auth/request-password-reset', '/api/auth/confirm-password-reset',
  '/api/auth/register-tenant', '/auth/register-tenant',
  '/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/refresh',
  '/api/v1/auth/request-password-reset', '/api/v1/auth/confirm-password-reset',
  // Roles
  '/api/v1/roles', '/roles',
  // Branding active resolver (public)
  '/api/branding', '/branding',
  // Embedding provider (dummy) for development/testing
  '/api/embedding',
  // Public plans endpoint
  '/api/billing/plans/public', '/billing/plans/public',
  '/api/system/config', '/system/config',
  '/auth/check-domain', '/api/auth/check-domain',
  '/auth/check-email', '/api/auth/check-email',
  '/auth/tenant-info', '/api/auth/tenant-info',
  '/auth/dev/tenants', '/api/auth/dev/tenants', '/api/v1/auth/dev/tenants',
  // Stress testing
  '/stress/attendance/session',
  // Public Sekolah Lookups
  '/api/sekolah/lookup-npsn',
  // Universal Daily Briefing Public Route
  '/api/reports/daily-briefing',
  '/reports/daily-briefing',
  // Hardware/IoT Gateways (Validated via device_id)
  '/api/attendance/devices/heartbeat',
  '/api/attendance/devices/tap'
];


export async function authMiddleware(
  request: any,
  reply: any
) {
  // Skip authentication for OPTIONS requests (CORS Preflight)

  if (request.method === 'OPTIONS') {
    return;
  }

  appendLog({
    type: 'auth_debug_start',
    url: request.url,
    hasAuth: !!request.headers.authorization
  });


  const routeConfig =
    (request as any).routeOptions?.config ||
    (request as any).routeConfig ||
    (request as any).context?.config;

  if (routeConfig && (routeConfig.skipAuth || routeConfig.public)) {
    if (request.log) {
      request.log.info({
        type: 'auth_debug_skipped',
        url: request.url,
        reason: 'routeConfig',
        config: routeConfig
      }, `[AUTH] Skipped due to route config: ${request.url}`);
    }
    return;
  }

  // Extract token from Authorization header or Query Parameter (for direct asset rendering in iframes)
  const rawTokenQuery = (request.query as any)?.token || (request.query as any)?.access_token;
  const tokenQuery = typeof rawTokenQuery === 'string' && rawTokenQuery.trim().length > 0
    ? rawTokenQuery.replace(/^Bearer\s+/i, '').trim()
    : undefined;

  if (!request.headers.authorization && tokenQuery) {
    request.headers.authorization = `Bearer ${tokenQuery}`;
  }

  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      let payload: UserPayload;
      if (tokenQuery) {
        payload = await (request as any).server.jwt.verify(tokenQuery) as UserPayload;
      } else {
        payload = await request.jwtVerify() as UserPayload;
      }

      if (payload) {
        const rawRole = (payload as any).roleName || (payload as any).role?.name || (typeof (payload as any).role === 'string' ? (payload as any).role : undefined);
        const normalizedRole = rawRole ? String(rawRole).trim().toUpperCase() : undefined;
        const normalizedUser = {
          ...payload,
          id: payload.id || (payload as any).userId || (payload as any).user_id,
          tenantId: payload.tenantId || (payload as any).tenant_id,
          tenant_id: (payload as any).tenant_id || payload.tenantId,
          roleName: normalizedRole
        };

        // Cek Force Logout Admin (SSOT): tolak JWT yang terbit sebelum waktu paksa logout
        const tokenIat = Number((payload as any).iat || 0);
        if (normalizedUser.id && tokenIat > 0) {
          const revoked = await tenantSecurityService.isTokenRevokedByForceLogout(normalizedUser.id, tokenIat);
          if (revoked) {
            return reply.status(401).send({
              code: 'SESSION_REVOKED',
              message: 'Sesi Anda telah dihentikan oleh Administrator Sekolah. Silakan login kembali.',
            });
          }
        }

        request.user = normalizedUser;
        request.tenantId = normalizedUser.tenantId;
      }
    } catch (err) {
      // Token invalid or expired - allow to continue only if endpoint is public
    }
  }

  // Skip authentication for public endpoints (ignore query string)
  const urlPath = String(request.url || '').split('?')[0];
  const isSystemConfigPath = (urlPath === '/api/system/config' || urlPath === '/system/config');
  const isVerifyEmailPublic =
    urlPath.startsWith('/api/auth/verify-email') || urlPath.startsWith('/auth/verify-email');

  const isLookupNpsnPublic = urlPath.startsWith('/api/sekolah/lookup-npsn') || urlPath.startsWith('/sekolah/lookup-npsn');
  const isAuthPublic = (urlPath.startsWith('/api/auth/') || urlPath.startsWith('/auth/')) && 
                       !urlPath.endsWith('/me') && 
                       !urlPath.endsWith('/logout') && 
                       !urlPath.endsWith('/impersonate') && 
                       !urlPath.endsWith('/change-password');
  const isInvoicePublic = 
    urlPath.startsWith('/api/invoice/public') || 
    urlPath.startsWith('/invoice/public') ||
    ((urlPath.startsWith('/api/invoice/') || urlPath.startsWith('/invoice/')) && urlPath.endsWith('/print'));
  const isPaymentPublic = urlPath.startsWith('/api/payment/public') || urlPath.startsWith('/payment/public');
  const isSosialisasiPublic = urlPath.startsWith('/api/public/sosialisasi') || urlPath.startsWith('/public/sosialisasi');
  const isRaporPublic = urlPath.startsWith('/api/public/rapor') || urlPath.startsWith('/public/rapor');
  const isDailyBriefingPublic = urlPath.startsWith('/api/reports/daily-briefing') || urlPath.startsWith('/reports/daily-briefing');
  const isDocumentDownload = urlPath.includes('/documents/') && urlPath.endsWith('/download');

  const isPublicEndpoint =
    (PUBLIC_ENDPOINTS.includes(urlPath) || isVerifyEmailPublic || isLookupNpsnPublic || isAuthPublic || isInvoicePublic || isPaymentPublic || isSosialisasiPublic || isRaporPublic || isDailyBriefingPublic || isDocumentDownload || urlPath.startsWith('/uploads/') || urlPath.startsWith('/api/uploads/')) &&
    (!isSystemConfigPath || request.method === 'GET');

  if (isPublicEndpoint) {
    if (request.log) {
      request.log.info({
        type: 'auth_debug_skipped',
        url: request.url,
        reason: 'isPublicEndpoint',
        tenantId: request.tenantId || null
      }, `[AUTH] Skipped public endpoint: ${request.url}`);
    }
    return;
  }

  if (!request.user) {
    request.log.warn({
      event: 'AUTH_MISSING_HEADER',
      path: urlPath,
      ip: request.ip
    }, `[AUTH] Missing/Invalid Header | Path: ${urlPath} | IP: ${request.ip}`);
    return reply.status(401).send({
      code: 'UNAUTHORIZED',
      message: 'Missing or invalid authorization header'
    });
  }

  const normalizedUser = request.user;
  const roleName = normalizedUser.roleName;
  const tenantIdFromPayload = normalizedUser.tenantId;

  // Token Tenant Integrity Check (ANTI CROSS-TENANT)
  const isSuperAdminSystem = isSystemSuperAdmin(roleName, tenantIdFromPayload);

  if (!isSuperAdminSystem) {
    if (!tenantIdFromPayload) {
      request.log.warn({
        event: 'AUTH_TENANT_MISSING',
        user: normalizedUser.email,
        role: roleName,
        path: urlPath
      }, `[AUTH DEBUG] Token missing tenantId! User: ${normalizedUser.email}`);
      return reply.status(401).send({
        code: 'UNAUTHORIZED',
        message: 'Invalid token: missing tenant context'
      });
    }

    if (request.tenantId && request.tenantId !== tenantIdFromPayload) {
      request.log.info({
        event: 'AUTH_TENANT_ADJUSTED',
        resolved: request.tenantId,
        token: tenantIdFromPayload,
        url: urlPath
      }, `[AUTH] Adjusting request.tenantId to match token: ${tenantIdFromPayload}`);
    }
    request.tenantId = tenantIdFromPayload;
  }
}

