import { authController } from '../controllers/auth.controller';
import { demoProfilesController } from '../../tenant/controllers/demo-profiles.controller';
import { requireCapability } from '@/middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export async function authRoutes(fastify: any) {
  // Public Demo Profiles list for Login Page & Floating Switcher
  fastify.get('/demo-profiles', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: demoProfilesController.getPublicProfiles.bind(demoProfilesController),
  });

  // Public 1-Click Demo Login execution
  fastify.post('/demo-login', {
    preHandler: [ determineDataScope()],
    config: {
      skipAuth: true,
      public: true,
      rateLimit: { max: 30, timeWindow: '1 minute' },
    },
    handler: demoProfilesController.demoLogin.bind(demoProfilesController),
  });

  // Register endpoint - no authentication required
  fastify.post('/register', {
    preHandler: [ determineDataScope()],
    config: {
      skipAuth: true,
      public: true,
      rateLimit: { max: 5, timeWindow: '1 minute' }, // L5: anti mass-registration
    },
    handler: authController.register.bind(authController),
  });

  // Register tenant endpoint - no authentication required
  fastify.post('/register-tenant', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    schema: {
      description: 'Register new tenant with admin details',
      tags: ['Auth'],
      body: {
        type: 'object',
        required: ['tenant_name', 'tenant_domain', 'admin_full_name', 'admin_email', 'admin_password', 'admin_phone'],
        properties: {
          tenant_name: { type: 'string' },
          tenant_domain: { type: 'string' },
          npsn: { type: 'string', pattern: '^\\d{8}$' },
          admin_full_name: { type: 'string' },
          admin_email: { type: 'string' },
          admin_password: { type: 'string' },
          admin_phone: { type: 'string' },
          plan_id: { type: 'string' },
          billing_cycle_months: { type: 'number', enum: [1, 3, 6, 12] },
          academic_tier: { type: 'string', enum: ['MICRO', 'SMALL', 'MEDIUM', 'LARGE', 'ENTERPRISE'] },
          turnstile_token: { type: 'string' }
        }
      },
      response: {
        201: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object' }
          }
        },
        400: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' }
          }
        }
      }
    },
    handler: authController.registerTenant.bind(authController),
  });

  // Login endpoint - no authentication required
  fastify.post('/login', {
    preHandler: [ determineDataScope()], // Skip auth middleware for login
    config: {
      skipAuth: true,
      public: true,
      rateLimit: {
        max: 8,
        timeWindow: '1 minute',
        hook: 'preHandler',
        keyGenerator: (req: any) => {
          // Isolate rate-limit bucket per IP + account identifier (email/NISN/NIP)
          // Prevents students sharing a school Wi-Fi NAT router IP from blocking each other
          // while strictly preventing brute-force password guessing (max 8 attempts/min)
          const cfIp = req.headers?.['cf-connecting-ip'] ? String(req.headers['cf-connecting-ip']).trim() : '';
          const xff = (req.headers && req.headers['x-forwarded-for']) ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : '';
          const clientIp = cfIp || xff || req.ip || 'unknown';
          const bodyEmail = req.body && typeof req.body === 'object' ? String((req.body as any).email || '').trim().toLowerCase() : '';
          if (bodyEmail) {
            return `login:${clientIp}:${bodyEmail}`;
          }
          return `login:ip:${clientIp}`;
        }
      }
    },
    handler: authController.login.bind(authController),
  });

  // Dev-only helper: list tenants for localhost login dropdown (no auth)
  fastify.get('/dev/tenants', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.getDevTenants.bind(authController),
  });

  // Public Cloudflare Turnstile Site Key config (for Register Tenant & Forgot Password)
  fastify.get('/turnstile-config', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.getTurnstileConfig.bind(authController),
  });

  // Public tenant info by domain
  fastify.get('/tenant-info', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.tenantInfo.bind(authController),
  });

  // Check domain availability - public
  fastify.get('/check-domain', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.checkDomain.bind(authController),
  });

  // Get registration preset configuration for single-tenant mode - public
  fastify.get('/registration-preset', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.registrationPreset.bind(authController),
  });

  // Fresh Deploy Onboarding: Inspect Migration Bundle (.absenta)
  fastify.post('/inspect-initial-bundle', {
    bodyLimit: 2147483648, // 2 GB
    config: { skipAuth: true, public: true },
    handler: authController.inspectInitialBundle.bind(authController),
  });

  // Fresh Deploy Onboarding: Restore Initial Migration Bundle (.absenta)
  fastify.post('/restore-initial-bundle', {
    bodyLimit: 2147483648, // 2 GB
    config: { skipAuth: true, public: true },
    handler: authController.restoreInitialBundle.bind(authController),
  });


  // Check email availability - public
  fastify.get('/check-email', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.checkEmail.bind(authController),
  });
  
  // Also support path param style
  fastify.get('/check-email/:email', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.checkEmail.bind(authController),
  });

  // Refresh token endpoint - no authentication required
  fastify.post('/refresh', {
    preHandler: [ determineDataScope()], // Skip auth middleware for refresh
    config: { skipAuth: true, public: true },
    handler: authController.refresh.bind(authController),
  });

  // Verify email endpoint - no authentication required
  fastify.get('/verify-email', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.verifyEmail.bind(authController),
  });
  // Alternate route form with token as path param
  fastify.get('/verify-email/:token', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: async (request: any, reply: any) => {
      // Move path param into query to reuse controller logic
      request.query = request.query || {};
      (request.query as any).token = request.params?.token;
      return authController.verifyEmail(request, reply);
    },
  });
  // Confirm verify email - no authentication required
  fastify.post('/verify-email/confirm', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.confirmVerifyEmail.bind(authController),
  });

  // Resend verification email - no authentication required
  fastify.post('/resend-verification', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.resendVerification.bind(authController),
  });

  fastify.post('/request-password-reset', {
    preHandler: [ determineDataScope()],
    config: {
      skipAuth: true,
      public: true,
      rateLimit: {
        max: 3,
        timeWindow: '1 minute'
      }
    },
    handler: authController.requestPasswordReset.bind(authController),
  });

  fastify.post('/confirm-password-reset', {
    preHandler: [ determineDataScope()],
    config: { skipAuth: true, public: true },
    handler: authController.confirmPasswordReset.bind(authController),
  });

  // Get current user profile - requires authentication
  fastify.get('/me', {
    handler: authController.me.bind(authController),
  });

  // Impersonate - requires authentication and capability check
  fastify.post('/impersonate', {
    preHandler: [requireCapability('superadmin.tenants.impersonate'), determineDataScope()],
    handler: authController.impersonate.bind(authController),
  });

  // Impersonate Guru (Login Sebagai Guru) - requires authentication and academic.teachers.manage
  fastify.post('/impersonate-guru', {
    preHandler: [requireCapability('academic.teachers.manage'), determineDataScope()],
    handler: authController.impersonateGuru.bind(authController),
  });

  // Impersonate Siswa (Login Sebagai Siswa) - requires authentication and academic.students.manage (Admin only)
  fastify.post('/impersonate-siswa', {
    preHandler: [requireCapability('academic.students.manage'), determineDataScope()],
    handler: authController.impersonateSiswa.bind(authController),
  });

  // Logout - requires authentication
  fastify.post('/logout', {
    preHandler: [requireCapability('core.auth.logout'), determineDataScope()],
    handler: authController.logout.bind(authController),
  });

  // Change Password - requires authentication
  fastify.post('/change-password', {
    preHandler: [determineDataScope()],
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    },
    handler: authController.changePassword.bind(authController),
  });

  // Two-Factor Authentication (Google Authenticator TOTP) for Admin / Superadmin
  fastify.get('/2fa/status', {
    preHandler: [determineDataScope()],
    handler: authController.getTwoFactorStatus.bind(authController),
  });

  fastify.post('/2fa/setup', {
    preHandler: [determineDataScope()],
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    handler: authController.setupTwoFactor.bind(authController),
  });

  fastify.post('/2fa/enable', {
    preHandler: [determineDataScope()],
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    handler: authController.enableTwoFactor.bind(authController),
  });

  fastify.post('/2fa/disable', {
    preHandler: [determineDataScope()],
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    handler: authController.disableTwoFactor.bind(authController),
  });

  fastify.post('/2fa/static-pin', {
    preHandler: [determineDataScope()],
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    handler: authController.setTwoFactorStaticPin.bind(authController),
  });

  fastify.delete('/2fa/static-pin', {
    preHandler: [determineDataScope()],
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    handler: authController.removeTwoFactorStaticPin.bind(authController),
  });
}
