// auth-session.controller.ts — Auth Session Handler (Login, Logout, Refresh, Me, Impersonate, ChangePassword)
import { authService } from '../../services/auth.service';
import { authDb as prisma } from '../../services/repositories/auth.db';
import { LoginInput, UserResponse } from '../../types/auth.types';
import { authorizationService } from '../../services/authorization.service';
import { organizationalAuthorizationEngine } from '../../services/organizational-authorization.engine';
import { organizationalContextCache } from '../../services/organizational-context-cache';
import { getTenantCapabilities } from '@/utils/tenant-capabilities';
import { getEffectiveAbsensiMode } from '@/utils/attendanceModeHelper';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import { tenantSecurityService } from '@/modules/activity/services/tenant-security.service';
import { twoFactorService } from '../../services/two-factor.service';
import { cacheService } from '@/utils/cache.service';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import bcrypt from 'bcrypt';
import { getSmartParentAppUrl } from '@/utils/url-helper';
import * as jwt from 'jsonwebtoken';
import { BCRYPT_ROUNDS, MIN_PASSWORD_LENGTH, getJwtSecret } from '../../utils/auth-security.util';
export { getJwtSecret, MIN_PASSWORD_LENGTH, BCRYPT_ROUNDS };

import { authTenantController } from './auth-tenant.controller';
import { refreshTokenService } from '../../services/refresh-token.service';
import { isSaasScenario } from '@/utils/deployScenario';

function maskLoginIdentifier(raw: string): string {
  const s = raw.trim();
  if (!s) return 'unknown';
  if (s.includes('@')) {
    const [local, domain] = s.split('@');
    const head = local.slice(0, 2);
    return `${head}***@${domain}`;
  }
  if (s.length <= 6) return `${s.slice(0, 2)}***`;
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

function reportTenantLockoutToLicenseServer(params: {
  action?: 'TENANT_LOGIN_LOCKED' | 'TENANT_PASSWORD_SPRAY_BLOCKED';
  ipAddress: string;
  identifier: string;
  domain: string;
  attempts: number;
  detail?: string;
}): void {
  const licenseServerUrl = (process.env.LICENSE_SERVER_URL || 'https://api.absenta.id').replace(/\/+$/, '');
  const maskedTarget = maskLoginIdentifier(params.identifier);

  (async () => {
    try {
      let licenseKey = String(process.env.LICENSE_KEY || '').trim();
      if (!licenseKey) {
        const cfg = await prisma.config.findFirst({ where: { key: 'license_key' }, select: { value: true } }).catch(() => null);
        if (cfg?.value) licenseKey = String(cfg.value).trim();
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (licenseKey) headers['X-License-Key'] = licenseKey;
      if (isSaasScenario()) {
        headers['X-Platform-Key'] = process.env.PLATFORM_API_KEY || process.env.JWT_SECRET || 'absenta-platform-saas';
      }
      if (!headers['X-License-Key'] && !headers['X-Platform-Key']) return;

      await fetch(`${licenseServerUrl}/api/platform/security-event`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: params.action || 'TENANT_LOGIN_LOCKED',
          ipAddress: params.ipAddress,
          target: maskedTarget,
          domain: params.domain,
          schoolName: params.domain || undefined,
          attempts: params.attempts,
          detail:
            params.detail ||
            `${params.domain ? `${params.domain} • ` : ''}Akun ${maskedTarget} terkunci 15m (${params.attempts}x gagal)`,
        }),
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Fire-and-forget: tidak boleh mengganggu respons login sekolah
    }
  })();
}

export const authSessionController = {
  async login(request: any, reply: any) {
    let logDomain = '';
    const cfIpHeader = request.headers?.['cf-connecting-ip'];
    const xffHeader = request.headers?.['x-forwarded-for'];
    const clientIp =
      (cfIpHeader ? String(cfIpHeader).trim() : '') ||
      (xffHeader ? String(xffHeader).split(',')[0].trim() : '') ||
      String(request.ip || 'unknown');
    const rawEmailIdentifier = String((request.body as any)?.email || '').trim().toLowerCase();
    const lockoutKey = rawEmailIdentifier ? `auth:login_fail:${clientIp}:${rawEmailIdentifier}` : null;
    const MAX_LOGIN_FAILURES = 6;
    const LOCKOUT_TTL_SECONDS = 15 * 60; // 15 menit

    try {
      const { email, password } = request.body as LoginInput;

      // Anti Brute-Force Progressive Lockout (Per IP + Account, 6x gagal -> kunci 15 menit)
      if (lockoutKey) {
        try {
          const failCount = Number((await cacheService.get<number>(lockoutKey)) || 0);
          if (failCount >= MAX_LOGIN_FAILURES) {
            reply.status(429);
            return {
              success: false,
              error: 'TOO_MANY_LOGIN_ATTEMPTS',
              message: 'Terlalu banyak percobaan login gagal. Demi keamanan, silakan coba kembali dalam 15 menit.',
            };
          }
        } catch {}
      }
      const headerHostRaw = request.headers['x-forwarded-host'] || request.headers['host'] || '';
      const hostNoPort = headerHostRaw ? String(headerHostRaw).toLowerCase().split(':')[0] : '';
      const tenantDomainHeaderRaw = request.headers['x-tenant-domain'] || request.headers['x-tenant-sub'] || '';
      logDomain = tenantDomainHeaderRaw ? String(tenantDomainHeaderRaw).toLowerCase().trim() : hostNoPort;
      
      // Validate required fields
      if (!email || !password) {
        reply.status(400);
        return {
          success: false,
          message: 'Email and password are required',
        };
      }

      const headerHostRawPre = request.headers['x-forwarded-host'] || request.headers['host'] || '';
      const hostNoPortPre = (headerHostRawPre ? String(headerHostRawPre).toLowerCase() : '').split(':')[0];
      const isLocalHostRequest = hostNoPortPre === 'localhost' || hostNoPortPre === '127.0.0.1';
      const isPrivateLanRequest = /^10\./.test(hostNoPortPre) || /^192\.168\./.test(hostNoPortPre) || /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostNoPortPre);
      const devAllowLocalLogin = (process.env.DEV_ALLOW_LOCALHOST_LOGIN || '').toLowerCase() === 'true';
      const isProd = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
      const allowLocalDevLogin = (isLocalHostRequest || isPrivateLanRequest) && (devAllowLocalLogin || !isProd);

      let isDemoTenantRequest = false;
      if (request.body && typeof (request.body as any).tenant_id !== 'undefined') {
        const tenantIdFromBody = String((request.body as any).tenant_id || '').trim();
        const isDemoTenant = tenantIdFromBody === '2acb7e12-d264-4784-8262-8f7369061542' || tenantIdFromBody === 'demo-tenant-absenta';
        const isDemoHost = hostNoPortPre.includes('demo') || hostNoPortPre === 'demo.absenta.id';
        isDemoTenantRequest = isDemoTenant || isDemoHost;

        if (!allowLocalDevLogin && !isDemoTenantRequest) {
          const superUser = await prisma.user.findFirst({ where: { email, Role: { is: { name: 'SUPERADMIN' } } } });
          if (!superUser) {
            try {
              await logLoginFailedOnce('TENANT_ID_NOT_ALLOWED', email, logDomain);
            } catch {}
            reply.status(400);
            return {
              success: false,
              message: 'Invalid payload: tenant_id not allowed',
            };
          }
        } else if (tenantIdFromBody) {
          const tenantRecord = await prisma.tenant.findUnique({ where: { id: tenantIdFromBody } });
          if (!tenantRecord) {
            try {
              await logLoginFailedOnce('INVALID_TENANT_ID_DEV_LOCALHOST', email, logDomain);
            } catch {}
            reply.status(400);
            return { success: false, message: 'Invalid tenant_id provided' };
          }
        }
      }

      // Resolve tenant strictly from body / domain / header
      let resolvedTenantId: string | null = null;
      let resolutionMethod: 'DOMAIN' | 'BODY' | 'EMAIL_FALLBACK' = 'DOMAIN';

      // 1. Priority 1 (Dev / Localhost / Demo Switcher / Explicit Body Selection): Check body.tenant_id first
      if (allowLocalDevLogin || isDemoTenantRequest) {
        const bodyTenantIdRaw = (request.body && (request.body as any).tenant_id) ? String((request.body as any).tenant_id).trim() : '';
        if (bodyTenantIdRaw) {
          const tenantRecord = await prisma.tenant.findUnique({ where: { id: bodyTenantIdRaw } });
          if (tenantRecord) {
            resolvedTenantId = tenantRecord.id;
            resolutionMethod = 'BODY';
            logDomain = String(tenantRecord.custom_domain || tenantRecord.subdomain || logDomain).toLowerCase();
          }
        }
      }

      // 2. Priority 2: Host header / domain resolution
      if (!resolvedTenantId) {
        const tenantRecord = await authTenantController.resolveTenantByHost(request.headers);
        if (tenantRecord) {
          resolvedTenantId = tenantRecord.id;
          logDomain = String(tenantRecord.custom_domain || tenantRecord.subdomain || logDomain).toLowerCase();
        }
      }

      // 3. Priority 3: Email fallback in dev/local mode if still unresolved
      if (allowLocalDevLogin && !resolvedTenantId) {
        try {
          let resolvedEmailForDev = email;
          if (email && !email.includes('@')) {
            const siswa = await prisma.siswa.findFirst({
              where: {
                OR: [
                  { nisn: email },
                  { nis: email }
                ]
              },
              select: { User: { select: { email: true } } }
            });
            if (siswa && siswa.User?.email) {
              resolvedEmailForDev = siswa.User.email;
            }
          }
          // Exclude system tenant for regular demo users
          const devUser = await prisma.user.findFirst({
            where: { email: resolvedEmailForDev, tenant_id: { not: 'system' } },
            select: { tenant_id: true, Role: { select: { name: true } } }
          }) || await prisma.user.findFirst({
            where: { email: resolvedEmailForDev },
            select: { tenant_id: true, Role: { select: { name: true } } }
          });
          if (devUser) {
            resolvedTenantId = devUser.Role?.name === 'SUPERADMIN' ? 'system' : String(devUser.tenant_id || '');
            resolutionMethod = 'EMAIL_FALLBACK';
          }
        } catch {}
      }
        
      // Check if user is a system superadmin (Allow cross-domain access)
      // We capture the original resolved tenant ID (if any) for audit purposes
      let detectedTenantId = resolvedTenantId; 
      
      const superUser = await prisma.user.findFirst({ where: { email, Role: { is: { name: 'SUPERADMIN' } } } });
      if (superUser) {
        resolvedTenantId = 'system';
      }

      if (!resolvedTenantId) {
        // Smart Tenant Resolution by Email
        // If tenant is not resolved by domain/header/body, try to find user's tenant by email
        if (email) {
          try {
            const users = await prisma.user.findMany({
              where: { email },
              select: { tenant_id: true, Role: { select: { name: true } } }
            });
            
            if (users.length === 1) {
              const u = users[0];
              if (u.Role?.name === 'SUPERADMIN') {
                 resolvedTenantId = 'system';
              } else {
                 // Check if we need to redirect user to their tenant subdomain
                 if (u.tenant_id) {
                   const tenant = await prisma.tenant.findUnique({ where: { id: u.tenant_id } });
                   if (tenant) {
                      let tenantLoginUrl = '';
                      // FIX: Gunakan helper getSmartParentAppUrl agar logika pembentukan URL konsisten dan tidak duplikat
                      tenantLoginUrl = `${getSmartParentAppUrl(tenant, tenant.id)}/login`;

                      if (isProd && !allowLocalDevLogin) {
                        reply.status(403); // Forbidden on this domain, but with redirect info
                        return {
                          success: false,
                          error: 'REDIRECT_REQUIRED',
                          reason: 'REDIRECT_REQUIRED',
                          message: 'Silakan login melalui domain sekolah Anda.',
                          redirectUrl: tenantLoginUrl,
                          tenantName: tenant.name,
                          tenantDomain: tenant.subdomain
                        };
                      }
                   }
                 }
                 resolvedTenantId = u.tenant_id;
              }
              resolutionMethod = 'EMAIL_FALLBACK';
            } else if (users.length > 1) {
               // If multiple tenants found for same email, and one is SUPERADMIN, prefer system
               const superAdmin = users.find(u => u.Role?.name === 'SUPERADMIN');
               if (superAdmin) {
                 resolvedTenantId = 'system';
               } else {
                 reply.status(400);
                 return {
                   success: false,
                   error: 'AMBIGUOUS_TENANT',
                   reason: 'AMBIGUOUS_TENANT',
                   message: 'Email terdaftar di banyak tenant. Mohon login dari domain khusus atau sertakan tenant ID.'
                 };
               }
            }
          } catch (e) {}
        }

        if (!resolvedTenantId) {
          try {
            await logLoginFailedOnce('TENANT_DOMAIN_NOT_RECOGNIZED', email, logDomain);
          } catch {}
          reply.status(400);
          return {
            success: false,
            error: 'TENANT_NOT_RESOLVED',
            reason: 'TENANT_NOT_RESOLVED',
            message: 'Domain tidak terdaftar untuk tenant manapun. Silakan gunakan domain resmi institusi Anda.',
          };
        }
      }

      // Cek Manual IP Blocklist Tenant (SSOT) sebelum memproses login
      if (resolvedTenantId && resolvedTenantId !== 'system') {
        const isIpBlocked = await tenantSecurityService.isIpBlockedForTenant(resolvedTenantId, clientIp);
        if (isIpBlocked) {
          reply.status(403);
          return {
            success: false,
            error: 'IP_BLOCKED_BY_TENANT',
            message: 'Akses dari alamat IP Anda saat ini diblokir oleh Administrator Sekolah.',
          };
        }
      }

      const loginInput: LoginInput = {
        email,
        password,
        tenant_id: (resolvedTenantId ?? '') as any,
      };

      const { user } = await authService.login(loginInput);

      // Verifikasi 2FA (Google Authenticator dan/atau PIN Statis) jika akun mengaktifkannya
      const totpCodeInput = String((request.body as any)?.totp_code || '').trim();
      const twoFaCheck = await twoFactorService.verifyForLogin(
        user.id,
        user.tenant_id || 'system',
        totpCodeInput
      );
      if (twoFaCheck.required && !twoFaCheck.valid) {
        if (twoFaCheck.missingCode) {
          const hasTotp = twoFaCheck.methods.includes('TOTP');
          const hasPin = twoFaCheck.methods.includes('STATIC_PIN');
          const challengeMessage =
            hasTotp && hasPin
              ? 'Akun ini dilindungi 2FA. Masukkan 6 digit Google Authenticator atau PIN Cadangan Statis Anda.'
              : hasPin
                ? 'Akun ini dilindungi 2FA Metode PIN. Masukkan PIN Statis Anda untuk melanjutkan.'
                : 'Akun ini dilindungi Google Authenticator (2FA). Masukkan 6 digit kode untuk melanjutkan.';
          // Kembalikan HTTP 200 (step-1 2FA challenge) agar tidak memicu interceptor 401 di frontend
          reply.status(200);
          return {
            success: false,
            error: 'TWO_FACTOR_REQUIRED',
            requires2fa: true,
            twoFactorMethods: twoFaCheck.methods,
            message: challengeMessage,
          };
        }
        // Kode 2FA salah -> hitung ke proteksi brute-force lockout
        if (lockoutKey) {
          try {
            const prevFails = Number((await cacheService.get<number>(lockoutKey)) || 0);
            const nextFails = prevFails + 1;
            await cacheService.set(lockoutKey, nextFails, LOCKOUT_TTL_SECONDS);
          } catch {}
        }
        try {
          await prisma.activityLog.create({
            data: {
              tenant_id: user.tenant_id || 'system',
              user_id: user.id,
              action: 'LOGIN_FAILED',
              entity: 'AUTH',
              entity_id: user.id,
              metadata: JSON.stringify({
                email: user.email,
                domain: logDomain,
                ip: clientIp,
                reason: 'INVALID_2FA_CODE',
              }),
            },
          });
        } catch {}
        reply.status(401);
        return {
          success: false,
          error: 'INVALID_2FA_CODE',
          requires2fa: true,
          twoFactorMethods: twoFaCheck.methods,
          message: twoFaCheck.methods.includes('STATIC_PIN')
            ? 'Kode 2FA / PIN Statis tidak valid. Silakan periksa kembali dan coba lagi.'
            : 'Kode 6 digit Google Authenticator tidak valid. Periksa kode terbaru di HP Anda.',
        };
      }
      if (twoFaCheck.required && twoFaCheck.valid && twoFaCheck.usedMethod === 'STATIC_PIN') {
        try {
          await prisma.activityLog.create({
            data: {
              tenant_id: user.tenant_id || 'system',
              user_id: user.id,
              action: 'TWO_FACTOR_STATIC_PIN_LOGIN',
              entity: 'SECURITY',
              entity_id: user.id,
              metadata: JSON.stringify({
                email: user.email,
                domain: logDomain,
                ip: clientIp,
              }),
            },
          });
        } catch {}
      }

      // --- GUARD LOGIKA (MANDATORY SECURITY CHECKS) ---

      // SYARAT 1: Strict Verification (User ↔ Tenant)
      // Jika login menggunakan tenant_id dari BODY, kita wajib memastikan user benar-benar anggota tenant tersebut.
      // Meskipun authService.login sudah melakukan filter, kita tambahkan double-check eksplisit untuk kepatuhan (compliance).
      // Jika user bukan SUPERADMIN dan tenant_id user tidak sama dengan yang diminta -> 403 Forbidden.
      if (resolutionMethod === 'BODY' && user.role.name !== 'SUPERADMIN') {
        if (user.tenant_id !== resolvedTenantId) {
          try {
            await prisma.activityLog.create({
              data: {
                tenant_id: 'system', // Log ke system untuk audit keamanan
                user_id: user.id,
                action: 'LOGIN_BLOCKED_TENANT_MISMATCH',
                entity: 'USER',
                entity_id: user.id,
                metadata: JSON.stringify({ 
                  email: user.email, 
                  requested_tenant: resolvedTenantId,
                  actual_tenant: user.tenant_id,
                  resolution_method: resolutionMethod
                })
              }
            });
          } catch {}
          reply.status(403);
          return {
             success: false,
             error: 'FORBIDDEN',
             reason: 'TENANT_MISMATCH',
             message: 'Anda tidak memiliki akses ke tenant ini.'
          };
        }
      }

      // SYARAT 3: Audit Log WAJIB
      // Setiap login via tenant_id body atau email fallback HARUS tercatat dengan reason yang jelas.
      if (resolutionMethod !== 'DOMAIN' || (detectedTenantId && detectedTenantId !== resolvedTenantId)) {
         try {
           await prisma.activityLog.create({
             data: {
               tenant_id: user.role.name === 'SUPERADMIN' ? 'system' : user.tenant_id,
               user_id: user.id,
               action: 'LOGIN_WITH_RISK_FALLBACK',
               entity: 'USER',
               entity_id: user.id,
               metadata: JSON.stringify({
                 email: user.email,
                 domain: logDomain,
                 resolution_method: resolutionMethod,
                 resolved_tenant_id: resolvedTenantId,
                 detected_initial_tenant: detectedTenantId,
                 reason: resolutionMethod === 'EMAIL_FALLBACK' ? 'DOMAIN_UNKNOWN_EMAIL_UNIQUE' : 'TENANT_ID_IN_BODY'
               })
             }
           });
         } catch {}
      }
      // ------------------------------------------------

      if ((process.env.REQUIRE_EMAIL_VERIFICATION || '').toLowerCase() === 'true') {
        const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
        if (dbUser && !dbUser.email_verified) {
          try {
            await prisma.activityLog.create({
              data: {
                tenant_id: dbUser.tenant_id,
                user_id: user.id,
                action: 'LOGIN_BLOCKED_EMAIL_NOT_VERIFIED',
                entity: 'USER',
                entity_id: user.id,
                metadata: JSON.stringify({ email: user.email, domain: logDomain })
              }
            });
          } catch {}
          reply.status(403);
          return { success: false, message: 'Email belum diverifikasi' };
        }
      }

      // Generate JWT access token (short-lived: 15 menit)
      const tokenPayload = {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        name: user.full_name,
        tenantId: user.tenant_id,
        roleId: user.role.id,
        roleName: user.role.name,
        exp: Math.floor(Date.now() / 1000) + (15 * 60),
      };
      const token = jwt.sign(tokenPayload, getJwtSecret());

      // ✅ C1 Fix: Refresh token disimpan di DB (hash), bukan JWT — mendukung revokasi
      // Standar Industri: jika remember_me = true, masa aktif refresh token 30 hari. Jika false, 1 hari.
      const deviceHint = String(request.headers['user-agent'] || '').slice(0, 120);
      const reqBody = (request.body || {}) as any;
      const isRemember = reqBody.remember_me === true || reqBody.rememberMe === true;
      const refreshExpiresDays = isRemember ? 30 : 1;

      const refreshToken = await refreshTokenService.createRefreshToken(
        user.id,
        user.tenant_id || 'system',
        deviceHint,
        refreshExpiresDays
      );

      try {
        const logTenantId = user.role.name === 'SUPERADMIN' ? 'system' : user.tenant_id;
        
        // Audit for SUPERADMIN Cross-Domain Login
        // If SUPERADMIN logs in from a domain that resolves to a specific tenant (not system/unknown), log it.
        // resolvedTenantId was forced to 'system' above, so we check detectedTenantId.
        if (user.role.name === 'SUPERADMIN' && detectedTenantId && detectedTenantId !== 'system') {
           await prisma.activityLog.create({
            data: {
              tenant_id: 'system',
              user_id: user.id,
              action: 'SUPERADMIN_LOGIN_CROSS_DOMAIN',
              entity: 'USER',
              entity_id: user.id,
              metadata: JSON.stringify({ 
                superadmin_user_id: user.id,
                accessed_domain: logDomain,
                resolved_tenant_id: detectedTenantId,
                request_ip: request.ip
              })
            }
          });
        }

        activityLogService.logEvent({
          event_type: 'USER_LOGIN',
          tenant_id: logTenantId,
          user_id: user.id,
          entity: 'USER',
          entity_id: user.id,
          metadata: { email: user.email, domain: logDomain },
        });
      } catch {}

      // Login berhasil -> bersihkan penghitung percobaan gagal & tandai IP sebagai Trusted NAT IP (2 jam)
      const unlockTenantId = String(resolvedTenantId || (user as any)?.tenant_id || (user as any)?.tenantId || '');
      if (unlockTenantId && unlockTenantId !== 'system') {
        tenantSecurityService.markIpTrustedForTenant(unlockTenantId, clientIp).catch(() => {});
        // Audit & Notifikasi WA jika akun penting (Admin/Kepsek/Bendahara/Waka) login dari IP/perangkat baru
        tenantSecurityService
          .handlePrivilegedLoginAlert({
            tenantId: unlockTenantId,
            userId: user.id,
            email: user.email,
            fullName: user.full_name || user.email,
            roleName: user.role?.name || '',
            positionCodes: (user as any)?.position_codes || [],
            ipAddress: clientIp,
            userAgent: String(request.headers['user-agent'] || ''),
            domain: logDomain,
          })
          .catch(() => {});
      }
      if (lockoutKey) {
        cacheService.delete(lockoutKey).catch(() => {});
        if (unlockTenantId && unlockTenantId !== 'system') {
          tenantSecurityService.removeLockoutFromIndex(unlockTenantId, lockoutKey).catch(() => {});
        }
      }

      reply.status(200);
      return {
        success: true,
        message: 'Login successful',
        data: {
          user,
          token,
          refreshToken,
        },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Login failed';
      // Catat kegagalan login untuk proteksi brute-force lockout (15 menit setelah 6x gagal)
      if (lockoutKey && /Invalid credentials|User Not Found|password/i.test(errorMessage)) {
        try {
          const prevFails = Number((await cacheService.get<number>(lockoutKey)) || 0);
          const nextFails = prevFails + 1;
          await cacheService.set(lockoutKey, nextFails, LOCKOUT_TTL_SECONDS);

          const rawHostReport = request.headers['x-forwarded-host'] || request.headers['host'] || '';
          const domainReport =
            (typeof logDomain === 'string' && logDomain) ||
            (rawHostReport ? String(rawHostReport).toLowerCase().split(':')[0] : '');

          const matchedTenant = domainReport
            ? await prisma.tenant
                .findFirst({
                  where: {
                    OR: [
                      { custom_domain: domainReport },
                      { subdomain: domainReport },
                      { subdomain: domainReport.split('.')[0] },
                    ],
                  },
                  select: { id: true },
                })
                .catch(() => null)
            : null;

          if (nextFails === MAX_LOGIN_FAILURES) {
            reportTenantLockoutToLicenseServer({
              action: 'TENANT_LOGIN_LOCKED',
              ipAddress: clientIp,
              identifier: rawEmailIdentifier,
              domain: domainReport,
              attempts: nextFails,
            });
            // Catat juga ke Security Center Tenant Sekolah agar Admin Sekolah bisa memantau & membuka kunci
            try {
              if (matchedTenant?.id) {
                await tenantSecurityService.recordLockout({
                  tenantId: matchedTenant.id,
                  lockoutKey,
                  ipAddress: clientIp,
                  identifier: rawEmailIdentifier,
                  domain: domainReport,
                  attempts: nextFails,
                  ttlSeconds: LOCKOUT_TTL_SECONDS,
                });
              }
            } catch {}
          }

          // Deteksi & Auto-Block Password Spraying (NAT-Safe: hanya blokir IP asing tanpa login sukses)
          if (matchedTenant?.id && rawEmailIdentifier) {
            const sprayResult = await tenantSecurityService.trackFailedLoginForPasswordSpray({
              tenantId: matchedTenant.id,
              ipAddress: clientIp,
              identifier: rawEmailIdentifier,
              domain: domainReport,
            });
            if (sprayResult.autoBlocked) {
              reportTenantLockoutToLicenseServer({
                action: 'TENANT_PASSWORD_SPRAY_BLOCKED',
                ipAddress: clientIp,
                identifier: `${sprayResult.fakeCount} akun fiktif`,
                domain: domainReport,
                attempts: sprayResult.distinctCount,
                detail: `${domainReport ? `${domainReport} • ` : ''}${sprayResult.reason || 'Auto-Block Password Spraying (24j)'}`,
              });
            }
          }
        } catch {}
      }
      const rawHostCatch = request.headers['x-forwarded-host'] || request.headers['host'] || '';
      const loginDomainCatch = rawHostCatch ? String(rawHostCatch).toLowerCase().split(':')[0] : '';
      const tenantHeaderCatch = request.headers['x-tenant-domain'] || request.headers['x-tenant-sub'] || '';
      const domainForLog = (typeof logDomain === 'string' && logDomain) ? logDomain : (tenantHeaderCatch ? String(tenantHeaderCatch).toLowerCase().trim() : loginDomainCatch);
      const emailCatch = (request.body && (request.body as any).email) ? String((request.body as any).email) : '';
      
      if (errorMessage === 'Invalid credentials') {
        try { await logLoginFailedOnce('INVALID_CREDENTIALS', emailCatch, domainForLog, undefined, clientIp); } catch {}
        reply.status(401);
        return {
          success: false,
          error: 'LOGIN_FAILED',
          reason: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        };
      }

      if (errorMessage === 'Tenant is suspended') {
        reply.status(403);
        return {
          success: false,
          message: 'Tenant is suspended',
        };
      }

      try {
        await prisma.activityLog.create({
          data: {
            tenant_id: 'system',
            action: 'LOGIN_ERROR',
            entity: 'USER',
            metadata: JSON.stringify({ message: errorMessage, email: emailCatch, domain: domainForLog })
          }
        });
      } catch {}
      reply.status(500);
      return {
        success: false,
        message: 'Internal server error',
      };
    }
  },
  async getTwoFactorStatus(request: any, reply: any) {
    try {
      const user = request.user;
      if (!user?.id) {
        reply.status(401);
        return { success: false, message: 'Unauthorized' };
      }
      const roleName = user.roleName || user.role?.name || '';
      const eligible = twoFactorService.isEligibleRole(roleName);
      const status = await twoFactorService.getStatus(user.id, user.tenantId || user.tenant_id || 'system', roleName);
      return {
        success: true,
        data: { ...status, eligible },
      };
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: 'Gagal memeriksa status 2FA.' };
    }
  },

  async setupTwoFactor(request: any, reply: any) {
    try {
      const user = request.user;
      if (!user?.id) {
        reply.status(401);
        return { success: false, message: 'Unauthorized' };
      }
      const roleName = user.roleName || user.role?.name || '';
      if (!twoFactorService.isEligibleRole(roleName)) {
        reply.status(403);
        return { success: false, message: 'Fitur 2FA Google Authenticator hanya tersedia untuk akun Admin / Superadmin.' };
      }
      const tenantId = user.tenantId || user.tenant_id || 'system';
      let schoolName: string | undefined;
      if (tenantId && tenantId !== 'system') {
        const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }).catch(() => null);
        schoolName = tenant?.name || undefined;
      }
      const data = await twoFactorService.startSetup({
        userId: user.id,
        tenantId,
        email: user.email || user.id,
        schoolName,
      });
      return { success: true, data };
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: 'Gagal membuat QR Google Authenticator: ' + (err?.message || '') };
    }
  },

  async enableTwoFactor(request: any, reply: any) {
    try {
      const user = request.user;
      if (!user?.id) {
        reply.status(401);
        return { success: false, message: 'Unauthorized' };
      }
      const roleName = user.roleName || user.role?.name || '';
      if (!twoFactorService.isEligibleRole(roleName)) {
        reply.status(403);
        return { success: false, message: 'Fitur 2FA Google Authenticator hanya tersedia untuk akun Admin / Superadmin.' };
      }
      const code = String((request.body as any)?.code || '').trim();
      const result = await twoFactorService.enable({
        userId: user.id,
        tenantId: user.tenantId || user.tenant_id || 'system',
        code,
        email: user.email,
      });
      if (!result.success) {
        reply.status(400);
      }
      return result;
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: 'Gagal mengaktifkan 2FA.' };
    }
  },

  async disableTwoFactor(request: any, reply: any) {
    try {
      const user = request.user;
      if (!user?.id) {
        reply.status(401);
        return { success: false, message: 'Unauthorized' };
      }
      const code = String((request.body as any)?.code || '').trim();
      const result = await twoFactorService.disable({
        userId: user.id,
        tenantId: user.tenantId || user.tenant_id || 'system',
        code,
        email: user.email,
      });
      if (!result.success) {
        reply.status(400);
      }
      return result;
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: 'Gagal menonaktifkan 2FA.' };
    }
  },

  async setTwoFactorStaticPin(request: any, reply: any) {
    try {
      const user = request.user;
      if (!user?.id) {
        reply.status(401);
        return { success: false, message: 'Unauthorized' };
      }
      const roleName = user.roleName || user.role?.name || '';
      if (!twoFactorService.isStaticPinEligibleRole(roleName)) {
        reply.status(403);
        return { success: false, message: 'Fitur 2FA PIN / Kode Cadangan Statis saat ini hanya tersedia untuk akun Admin / Superadmin.' };
      }
      const pin = String((request.body as any)?.pin || '').trim();
      const currentPassword = String((request.body as any)?.currentPassword || '');
      const result = await twoFactorService.setStaticPin({
        userId: user.id,
        tenantId: user.tenantId || user.tenant_id || 'system',
        pin,
        currentPassword,
        email: user.email,
      });
      if (!result.success) {
        reply.status(400);
      }
      return result;
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: 'Gagal menyimpan PIN / Kode Cadangan Statis 2FA.' };
    }
  },

  async removeTwoFactorStaticPin(request: any, reply: any) {
    try {
      const user = request.user;
      if (!user?.id) {
        reply.status(401);
        return { success: false, message: 'Unauthorized' };
      }
      const roleName = user.roleName || user.role?.name || '';
      if (!twoFactorService.isStaticPinEligibleRole(roleName)) {
        reply.status(403);
        return { success: false, message: 'Fitur 2FA PIN / Kode Cadangan Statis saat ini hanya tersedia untuk akun Admin / Superadmin.' };
      }
      const currentPassword = String((request.body as any)?.currentPassword || '');
      const result = await twoFactorService.removeStaticPin({
        userId: user.id,
        tenantId: user.tenantId || user.tenant_id || 'system',
        currentPassword,
        email: user.email,
      });
      if (!result.success) {
        reply.status(400);
      }
      return result;
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: 'Gagal menonaktifkan PIN / Kode Cadangan Statis 2FA.' };
    }
  },

  async logout(request: any, reply: any) {
    try {
      const rawHost = request.headers['x-forwarded-host'] || request.headers['host'] || '';
      const headerDomain = rawHost ? String(rawHost).toLowerCase().split(':')[0] : '';
      const user = request.user;
      let domain = headerDomain;
      try {
        if (user?.tenant_id) {
          const t = await prisma.tenant.findUnique({ where: { id: user.tenant_id } });
          if (t) domain = String(t.custom_domain || t.subdomain || '').toLowerCase();
        }
      } catch {}
      const logTenantId = (user?.roleName === 'SUPERADMIN' && (!user?.tenant_id || user?.tenant_id === 'system')) ? 'system' : (user?.tenant_id || 'system');
      try {
        activityLogService.logEvent({
          event_type: 'USER_LOGOUT',
          tenant_id: logTenantId,
          user_id: user?.id ?? null,
          entity: 'USER',
          entity_id: user?.id ?? null,
          metadata: { email: user?.email, domain },
        });
      } catch {}
      reply.status(200);
      // ✅ Invalidasi cache posisi jabatan
      try { if (user?.id) await organizationalContextCache.invalidateUser(String(user.id)); } catch {}
      // ✅ C1 Fix: Revoke refresh token dari DB (revoke token spesifik jika ada, fallback all)
      try {
        const { refreshToken: rawRefreshToken } = (request.body as any) || {};
        if (rawRefreshToken) {
          await refreshTokenService.revokeByRawToken(String(rawRefreshToken));
        } else if (user?.id) {
          await refreshTokenService.revokeAllByUserId(String(user.id));
        }
      } catch {}
      return { success: true, message: 'Logout successful' };
    } catch (error) {
      reply.status(500);
      return { success: false, message: 'Internal server error' };
    }
  },
async refresh(request: any, reply: any) {
    try {
      const { refreshToken } = request.body;

      if (!refreshToken) {
        reply.status(400);
        return { success: false, error: 'BAD_REQUEST', reason: 'REFRESH_TOKEN_REQUIRED', message: 'Refresh token is required' };
      }

      // ✅ C1 Fix: Verifikasi refresh token via DB (bukan jwt.verify) — mendukung revokasi
      const verified = await refreshTokenService.verifyRefreshToken(String(refreshToken));
      if (!verified) {
        reply.status(401);
        return { success: false, error: 'UNAUTHORIZED', reason: 'INVALID_REFRESH_TOKEN', message: 'Invalid or expired refresh token' };
      }

      // Ambil data user terbaru dari DB untuk payload token baru
      const dbUser = await prisma.user.findUnique({
        where: { id: verified.userId },
        include: { Role: { include: { rolePermissions: { include: { Permission: true } } } } }
      });
      if (!dbUser || dbUser.status === 'INACTIVE') {
        await refreshTokenService.revokeAllByUserId(verified.userId); // Revoke semua token jika user nonaktif
        reply.status(401);
        return { success: false, error: 'UNAUTHORIZED', reason: 'USER_INACTIVE', message: 'Akun tidak aktif' };
      }

      // Generate access token baru
      const newToken = jwt.sign({
        id: dbUser.id,
        email: dbUser.email,
        full_name: dbUser.full_name,
        name: dbUser.full_name,
        tenantId: dbUser.tenant_id,
        roleId: dbUser.role_id,
        roleName: dbUser.Role?.name,
        exp: Math.floor(Date.now() / 1000) + (15 * 60), // 15 menit
      }, getJwtSecret());

      reply.status(200);
      return {
        success: true,
        message: 'Token refreshed successfully',
        data: { token: newToken },
      };
    } catch (error) {
      reply.status(401);
      return { success: false, error: 'UNAUTHORIZED', reason: 'INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' };
    }
  },
async me(request: any, reply: any) {
    try {
      // User data is available from auth middleware
      if (!request.user) {
        reply.status(401);
        return {
          success: false,
          message: 'Unauthorized',
        };
      }

      // Get fresh user data from database
      const user = await authService.getUserById(request.user.id, request.user.tenantId || undefined);

      if (!user) {
        reply.status(404);
        return {
          success: false,
          message: 'User not found',
        };
      }

      reply.status(200);
      return {
        success: true,
        message: 'User profile retrieved successfully',
        data: user,
      };
    } catch (error) {
      reply.status(500);
      return {
        success: false,
        message: 'Internal server error',
      };
    }
  },
async impersonate(request: any, reply: any) {
    try {
      const { tenantId } = request.body || {};
      if (!tenantId) {
        reply.status(400);
        return { success: false, message: 'ID Tenant target wajib dikirim' };
      }

      // 1. Dapatkan tenant target
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, name: true, subdomain: true, custom_domain: true, status: true, absensi_mode: true, gerbang_enabled: true }
      });
      if (!tenant) {
        reply.status(404);
        return { success: false, message: 'Tenant target tidak ditemukan' };
      }

      const status = tenant.status ? String(tenant.status).toUpperCase() : undefined;
      if (status === 'SUSPENDED' || status === 'DELETED') {
        reply.status(400);
        return { success: false, message: 'Tidak dapat masuk ke tenant yang ditangguhkan atau dihapus' };
      }

      // 2. Dapatkan user ADMIN sekolah target
      const adminRole = await prisma.role.findFirst({
        where: { name: 'ADMIN' }
      });
      if (!adminRole) {
        reply.status(500);
        return { success: false, message: 'Peran ADMIN sekolah tidak terkonfigurasi di database' };
      }

      const targetAdminUser = await prisma.user.findFirst({
        where: {
          tenant_id: tenantId,
          role_id: adminRole.id
        },
        include: {
          Role: {
            include: {
              rolePermissions: {
                include: { Permission: true }
              }
            }
          }
        }
      });

      if (!targetAdminUser) {
        reply.status(404);
        return { success: false, message: 'Tidak ada administrator terdaftar untuk tenant sekolah ini' };
      }

      // 3. Bentuk Payload User Response atas nama Admin sekolah target
      const userResponse: UserResponse = {
        id: targetAdminUser.id,
        email: targetAdminUser.email,
        full_name: targetAdminUser.full_name,
        role: {
          id: targetAdminUser.Role.id,
          name: targetAdminUser.Role.name,
          permissions: targetAdminUser.Role.rolePermissions?.map(rp => rp.Permission.id) ?? [],
        },
        tenant_id: targetAdminUser.tenant_id,
        has_completed_onboarding: targetAdminUser.has_completed_onboarding,
        created_at: targetAdminUser.created_at,
        updated_at: targetAdminUser.updated_at,
        tenant: null as any
      };

      const resolvedMode = await getEffectiveAbsensiMode(tenantId);

      userResponse.tenant = {
        id: tenant.id,
        name: tenant.name,
        absensi_mode: resolvedMode as any,
        gerbang_enabled: tenant.gerbang_enabled !== false,
      };

      // Tempelkan kapabilitas dan posisi organisasi
      // ✅ H4 Fix: Invalidasi cache target user agar position_codes selalu fresh dari DB
      try { await organizationalContextCache.invalidateUser(targetAdminUser.id); } catch {}
      const orgCtx = await organizationalAuthorizationEngine.resolveOrganizationalContext(targetAdminUser.id);
      userResponse.capabilities = await authorizationService.resolveUserCapabilities(targetAdminUser.id, { user: targetAdminUser });
      userResponse.position_codes = orgCtx.positions.map(p => p.code);
      
      const features = await getTenantCapabilities(tenant.id);
      userResponse.features = features;

      // 4. Generate JWT tokens
      const tokenPayload = {
        id: targetAdminUser.id,
        email: targetAdminUser.email,
        full_name: targetAdminUser.full_name,
        name: targetAdminUser.full_name,
        tenantId: targetAdminUser.tenant_id,
        roleId: targetAdminUser.Role.id,
        roleName: targetAdminUser.Role.name,
        exp: Math.floor(Date.now() / 1000) + (15 * 60), // 15 menit
      };

      const refreshTokenPayload = {
        id: targetAdminUser.id,
        email: targetAdminUser.email,
        full_name: targetAdminUser.full_name,
        name: targetAdminUser.full_name,
        tenantId: targetAdminUser.tenant_id,
        roleId: targetAdminUser.Role.id,
        roleName: targetAdminUser.Role.name,
        exp: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60), // 7 hari
      };

      const token = jwt.sign(tokenPayload, getJwtSecret());
      const refreshToken = jwt.sign(refreshTokenPayload, getJwtSecret());

      // 5. Catat Log Audit Impersonasi
      try {
        const supportUser = request.user;
        await prisma.activityLog.create({
          data: {
            tenant_id: 'system',
            user_id: supportUser?.id || null,
            action: 'SUPPORT_IMPERSONATION_STARTED',
            entity: 'TENANT',
            entity_id: tenantId,
            metadata: JSON.stringify({
              support_user_id: supportUser?.id,
              support_email: supportUser?.email,
              impersonated_user_id: targetAdminUser.id,
              impersonated_email: targetAdminUser.email,
              tenant_name: tenant.name,
              request_ip: request.ip
            })
          }
        });
      } catch (err) {
        console.error('Failed to log impersonation activity:', err);
      }

      return reply.status(200).send({
        success: true,
        message: 'Impersonation successful',
        data: {
          user: userResponse,
          token,
          refreshToken,
        }
      });
    } catch (error: any) {
      console.error('Error in impersonation controller:', error);
      return reply.status(500).send({ success: false, message: error.message || 'Internal server error' });
    }
  },
  async impersonateGuru(request: any, reply: any) {
    try {
      const caller = request.user;
      if (!caller) {
        reply.status(401);
        return { success: false, message: 'Tidak terotentikasi' };
      }

      const callerRole = String(caller.roleName || caller.Role?.name || caller.role?.name || '').toUpperCase();
      if (callerRole !== 'SUPERADMIN' && callerRole !== 'ADMIN') {
        reply.status(403);
        return { success: false, message: 'Hanya Administrator yang memiliki akses login sebagai guru' };
      }

      // Cegah impersonasi bertingkat
      if (caller.is_impersonated) {
        reply.status(400);
        return { success: false, message: 'Tidak dapat melakukan impersonasi saat berada di sesi impersonasi' };
      }

      const { guru_id, guruId } = request.body || {};
      const targetGuruId = String(guru_id || guruId || '').trim();
      if (!targetGuruId) {
        reply.status(400);
        return { success: false, message: 'ID Guru target wajib dikirim' };
      }

      // 1. Dapatkan data guru target
      const guru = await prisma.guru.findUnique({
        where: { id: targetGuruId },
        include: {
          User: {
            include: {
              Role: {
                include: {
                  rolePermissions: {
                    include: { Permission: true }
                  }
                }
              }
            }
          },
          Tenant: {
            select: {
              id: true,
              name: true,
              subdomain: true,
              custom_domain: true,
              status: true,
              absensi_mode: true
            }
          }
        }
      });

      if (!guru) {
        reply.status(404);
        return { success: false, message: 'Data guru tidak ditemukan' };
      }

      // 2. Tenant isolation check: Caller harus satu tenant dengan guru, kecuali SUPERADMIN
      const callerTenantId = caller.tenantId || caller.tenant_id;
      if (callerRole !== 'SUPERADMIN' && callerTenantId && callerTenantId !== guru.tenant_id) {
        reply.status(403);
        return { success: false, message: 'Anda tidak memiliki hak akses ke guru di tenant ini' };
      }

      // 3. Validasi akun user guru
      if (!guru.User) {
        reply.status(404);
        return { success: false, message: 'Guru ini belum memiliki akun user di sistem' };
      }

      if (guru.User.status === 'INACTIVE') {
        reply.status(400);
        return { success: false, message: 'Akun guru ini dalam status dinonaktifkan' };
      }

      const targetUser = guru.User;
      const targetRoleName = String(targetUser.Role?.name || '').toUpperCase();

      // Prohibit impersonating SUPERADMIN
      if (targetRoleName === 'SUPERADMIN') {
        reply.status(403);
        return { success: false, message: 'Tidak diizinkan login sebagai SUPERADMIN' };
      }

      // 4. Invalidate cache organisasi dan Redis cache agar posisi/tugas ter-fresh
      try {
        await organizationalContextCache.invalidateUser(targetUser.id);
        await cacheInvalidationService.invalidateUserCache(targetUser.tenant_id, targetUser.id);
      } catch {}

      // 5. Bangun userResponse lengkap menggunakan authService.getUserById
      const userResponse = await authService.getUserById(targetUser.id, targetUser.tenant_id);
      if (!userResponse) {
        reply.status(500);
        return { success: false, message: 'Gagal memuat profil pengguna guru' };
      }

      const impersonatorInfo = {
        id: caller.id,
        email: caller.email,
        name: caller.name || caller.full_name || 'Admin',
        role: callerRole
      };

      (userResponse as any).is_impersonated = true;
      (userResponse as any).impersonator = impersonatorInfo;

      // 6. Generate JWT token akses (masa aktif 1 jam untuk impersonasi pengawasan)
      const tokenPayload = {
        id: targetUser.id,
        email: targetUser.email,
        full_name: targetUser.full_name,
        name: targetUser.full_name,
        tenantId: targetUser.tenant_id,
        roleId: targetUser.Role.id,
        roleName: targetUser.Role.name,
        is_impersonated: true,
        impersonator_id: caller.id,
        impersonator_name: caller.name || caller.full_name,
        impersonator_role: callerRole,
        exp: Math.floor(Date.now() / 1000) + (60 * 60), // 1 jam
      };
      const token = jwt.sign(tokenPayload, getJwtSecret());

      // Generate refresh token
      let refreshToken = '';
      try {
        const deviceHint = `Impersonation by ${caller.email || caller.id}`;
        refreshToken = await refreshTokenService.createRefreshToken(
          targetUser.id,
          targetUser.tenant_id || 'system',
          deviceHint,
          1 // 1 hari
        );
      } catch {
        refreshToken = jwt.sign({
          id: targetUser.id,
          tenantId: targetUser.tenant_id,
          is_impersonated: true,
          exp: Math.floor(Date.now() / 1000) + (24 * 60 * 60)
        }, getJwtSecret());
      }

      // 7. Catat audit activity log
      try {
        await prisma.activityLog.create({
          data: {
            tenant_id: targetUser.tenant_id || 'system',
            user_id: caller.id,
            action: 'ADMIN_IMPERSONATE_TEACHER',
            entity: 'GURU',
            entity_id: guru.id,
            metadata: JSON.stringify({
              admin_id: caller.id,
              admin_email: caller.email,
              admin_name: caller.name || caller.full_name,
              guru_id: guru.id,
              guru_name: guru.nama_guru,
              guru_nip: guru.nip,
              target_user_id: targetUser.id,
              target_user_email: targetUser.email,
              request_ip: request.ip
            })
          }
        });
      } catch (logErr) {
        console.error('[ImpersonateGuru] Failed to log activity:', logErr);
      }

      return reply.status(200).send({
        success: true,
        message: `Berhasil login sebagai ${guru.nama_guru}`,
        data: {
          user: userResponse,
          token,
          refreshToken,
          impersonator: impersonatorInfo
        }
      });
    } catch (error: any) {
      console.error('Error in impersonateGuru controller:', error);
      return reply.status(500).send({
        success: false,
        message: error.message || 'Internal server error'
      });
    }
  },
  async impersonateSiswa(request: any, reply: any) {
    try {
      const caller = request.user;
      if (!caller) {
        reply.status(401);
        return { success: false, message: 'Tidak terotentikasi' };
      }

      const callerRole = String(caller.roleName || caller.Role?.name || caller.role?.name || '').toUpperCase();
      if (callerRole !== 'SUPERADMIN' && callerRole !== 'ADMIN') {
        reply.status(403);
        return { success: false, message: 'Hanya Administrator yang memiliki akses login sebagai siswa' };
      }

      // Cegah impersonasi bertingkat
      if (caller.is_impersonated) {
        reply.status(400);
        return { success: false, message: 'Tidak dapat melakukan impersonasi saat berada di sesi impersonasi' };
      }

      const { siswa_id, siswaId } = request.body || {};
      const targetSiswaId = String(siswa_id || siswaId || '').trim();
      if (!targetSiswaId) {
        reply.status(400);
        return { success: false, message: 'ID Siswa target wajib dikirim' };
      }

      // 1. Dapatkan data siswa target
      const siswa = await prisma.siswa.findUnique({
        where: { id: targetSiswaId },
        include: {
          Kelas: { select: { id: true, nama_kelas: true } },
          User: {
            include: {
              Role: {
                include: {
                  rolePermissions: {
                    include: { Permission: true }
                  }
                }
              }
            }
          },
          Tenant: {
            select: {
              id: true,
              name: true,
              subdomain: true,
              custom_domain: true,
              status: true,
              absensi_mode: true
            }
          }
        }
      });

      if (!siswa) {
        reply.status(404);
        return { success: false, message: 'Data siswa tidak ditemukan' };
      }

      // 2. Tenant isolation check: Caller harus satu tenant dengan siswa, kecuali SUPERADMIN
      const callerTenantId = caller.tenantId || caller.tenant_id;
      if (callerRole !== 'SUPERADMIN' && callerTenantId && callerTenantId !== siswa.tenant_id) {
        reply.status(403);
        return { success: false, message: 'Anda tidak memiliki hak akses ke siswa di tenant ini' };
      }

      if (siswa.status === 'KELUAR' || siswa.status === 'LULUS' || siswa.status === 'ALUMNI') {
        reply.status(400);
        return { success: false, message: `Tidak dapat login sebagai siswa dengan status ${siswa.status}` };
      }

      // 3. Validasi atau Buat otomatis akun user siswa jika belum ada
      let targetUser = siswa.User;
      if (!targetUser) {
        // Temukan Role SISWA di tenant ini atau sistem
        const siswaRole = await prisma.role.findFirst({
          where: {
            name: 'SISWA',
            OR: [
              { tenant_id: siswa.tenant_id },
              { tenant_id: null }
            ]
          }
        });

        if (!siswaRole) {
          reply.status(500);
          return { success: false, message: 'Role SISWA belum terkonfigurasi di sistem' };
        }

        const cleanNisn = siswa.nisn ? String(siswa.nisn).trim() : '';
        const cleanNis = siswa.nis ? String(siswa.nis).trim() : '';
        const emailPrefix = cleanNisn || cleanNis || siswa.id.slice(0, 8);
        const baseEmail = `${emailPrefix}@absenta.id`;

        const existingEmail = await prisma.user.findFirst({
          where: { email: baseEmail }
        });
        const finalEmail = existingEmail ? `siswa.${siswa.id.slice(0, 8)}@absenta.id` : baseEmail;

        const defaultPassword = await bcrypt.hash(cleanNisn || cleanNis || 'siswa123', 12);
        targetUser = await prisma.user.create({
          data: {
            email: finalEmail,
            full_name: siswa.nama_siswa,
            password: defaultPassword,
            role_id: siswaRole.id,
            tenant_id: siswa.tenant_id,
          },
          include: {
            Role: {
              include: {
                rolePermissions: {
                  include: { Permission: true }
                }
              }
            }
          }
        });

        // Link siswa ke user baru
        await prisma.siswa.update({
          where: { id: siswa.id },
          data: { user_id: targetUser.id }
        });
      }

      if (targetUser.status === 'INACTIVE') {
        reply.status(400);
        return { success: false, message: 'Akun siswa ini dalam status dinonaktifkan' };
      }

      const targetRoleName = String(targetUser.Role?.name || '').toUpperCase();
      if (targetRoleName === 'SUPERADMIN') {
        reply.status(403);
        return { success: false, message: 'Tidak diizinkan login sebagai SUPERADMIN' };
      }

      // 4. Invalidate cache organisasi dan Redis cache
      try {
        await organizationalContextCache.invalidateUser(targetUser.id);
        await cacheInvalidationService.invalidateUserCache(targetUser.tenant_id, targetUser.id);
      } catch {}

      // 5. Bangun userResponse lengkap menggunakan authService.getUserById
      const userResponse = await authService.getUserById(targetUser.id, targetUser.tenant_id);
      if (!userResponse) {
        reply.status(500);
        return { success: false, message: 'Gagal memuat profil pengguna siswa' };
      }

      const impersonatorInfo = {
        id: caller.id,
        email: caller.email,
        name: caller.name || caller.full_name || 'Admin',
        role: callerRole
      };

      (userResponse as any).is_impersonated = true;
      (userResponse as any).impersonator = impersonatorInfo;

      // 6. Generate JWT token akses (masa aktif 1 jam untuk impersonasi pengawasan)
      const tokenPayload = {
        id: targetUser.id,
        email: targetUser.email,
        full_name: targetUser.full_name,
        name: targetUser.full_name,
        tenantId: targetUser.tenant_id,
        roleId: targetUser.Role.id,
        roleName: targetUser.Role.name,
        is_impersonated: true,
        impersonator_id: caller.id,
        impersonator_name: caller.name || caller.full_name,
        impersonator_role: callerRole,
        exp: Math.floor(Date.now() / 1000) + (60 * 60), // 1 jam
      };
      const token = jwt.sign(tokenPayload, getJwtSecret());

      // Generate refresh token
      let refreshToken = '';
      try {
        const deviceHint = `Student Impersonation by ${caller.email || caller.id}`;
        refreshToken = await refreshTokenService.createRefreshToken(
          targetUser.id,
          targetUser.tenant_id || 'system',
          deviceHint,
          1 // 1 hari
        );
      } catch {
        refreshToken = jwt.sign({
          id: targetUser.id,
          tenantId: targetUser.tenant_id,
          is_impersonated: true,
          exp: Math.floor(Date.now() / 1000) + (24 * 60 * 60)
        }, getJwtSecret());
      }

      // 7. Catat audit activity log
      try {
        await prisma.activityLog.create({
          data: {
            tenant_id: targetUser.tenant_id || 'system',
            user_id: caller.id,
            action: 'ADMIN_IMPERSONATE_STUDENT',
            entity: 'SISWA',
            entity_id: siswa.id,
            metadata: JSON.stringify({
              admin_id: caller.id,
              admin_email: caller.email,
              admin_name: caller.name || caller.full_name,
              siswa_id: siswa.id,
              siswa_nama: siswa.nama_siswa,
              siswa_nis: siswa.nis,
              siswa_nisn: siswa.nisn,
              target_user_id: targetUser.id,
              target_user_email: targetUser.email,
              request_ip: request.ip
            })
          }
        });
      } catch (logErr) {
        console.error('[ImpersonateSiswa] Failed to log activity:', logErr);
      }

      return reply.status(200).send({
        success: true,
        message: `Berhasil login sebagai ${siswa.nama_siswa}`,
        data: {
          user: userResponse,
          token,
          refreshToken,
          impersonator: impersonatorInfo
        }
      });
    } catch (error: any) {
      console.error('Error in impersonateSiswa controller:', error);
      return reply.status(500).send({
        success: false,
        message: error.message || 'Internal server error'
      });
    }
  },
async changePassword(request: any, reply: any) {
    try {
      const userPayload = request.user;
      if (!userPayload || !userPayload.id) {
        return reply.status(401).send({ success: false, message: 'Tidak terotentikasi' });
      }

      const { current_password, new_password } = request.body || {};
      if (!current_password || !new_password) {
        return reply.status(400).send({ success: false, message: 'Password lama dan password baru wajib diisi' });
      }

      // ✅ H3 Fix: Gunakan MIN_PASSWORD_LENGTH terpusat (8 karakter)
      if (String(new_password).length < MIN_PASSWORD_LENGTH) {
        return reply.status(400).send({ success: false, message: `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter` });
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: userPayload.id }
      });

      if (!dbUser || !dbUser.password) {
        return reply.status(404).send({ success: false, message: 'Pengguna tidak ditemukan' });
      }

      const isMatch = await bcrypt.compare(current_password, dbUser.password);
      if (!isMatch) {
        return reply.status(400).send({ success: false, message: 'Password lama yang Anda masukkan salah' });
      }

      // ✅ H2 Fix: gunakan bcrypt rounds 12 (konsisten)
      const hashedPassword = await bcrypt.hash(new_password, 12);
      await prisma.user.update({
        where: { id: dbUser.id },
        data: { password: hashedPassword }
      });

      // ✅ H2+C1 Fix: Invalidasi cache + Revoke SEMUA refresh token aktif user
      // agar jika akun diambil alih dan password diganti, semua sesi attacker langsung tidak valid
      try { await organizationalContextCache.invalidateUser(String(dbUser.id)); } catch {}
      try { await refreshTokenService.revokeAllByUserId(String(dbUser.id)); } catch {}

      return reply.status(200).send({
        success: true,
        message: 'Password berhasil diperbarui! Semua sesi lain telah diakhiri.'
      });
    } catch (error: any) {
      // ✅ M6 Fix: Jangan expose error.message internal ke client
      console.error('Error in changePassword controller:', error);
      return reply.status(500).send({ success: false, message: 'Gagal memperbarui password. Silakan coba lagi.' });
    }
  }
};
async function logLoginFailedOnce(reason: string, email: string, domain: string, tenantId?: string, ipAddress?: string) {
  try {
    let tid = tenantId;
    if (!tid && domain) {
      const matched = await prisma.tenant.findFirst({
        where: {
          OR: [
            { custom_domain: domain },
            { subdomain: domain },
            { subdomain: domain.split('.')[0] },
          ],
        },
        select: { id: true },
      });
      tid = matched?.id;
    }
    tid = tid || 'system';
    const since = new Date(Date.now() - 5000);
    const signature = JSON.stringify({ reason, email, domain });
    const existing = await prisma.activityLog.findFirst({
      where: {
        tenant_id: tid,
        action: 'LOGIN_FAILED',
        entity: 'USER',
        metadata: { contains: signature },
        created_at: { gte: since }
      },
      orderBy: { created_at: 'desc' }
    });
    if (!existing) {
      await prisma.activityLog.create({
        data: {
          tenant_id: tid,
          action: 'LOGIN_FAILED',
          entity: 'USER',
          metadata: JSON.stringify({ reason, email, domain, ...(ipAddress ? { ip: ipAddress } : {}) })
        }
      });
    }
  } catch {}
}
