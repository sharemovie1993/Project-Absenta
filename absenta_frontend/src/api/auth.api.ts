import { requestWithFallback } from "./apiUtils";
import axios from '@/lib/axiosInstance';

// Types based on AUTH_MODULE_API.md
export interface LoginRequest {
  email: string;
  password: string;
  tenant_id?: string;
  remember_me?: boolean;
  totp_code?: string;
}

export interface LoginResponse {
  success: boolean;
  message: string;
  data: {
    user: {
      id: string;
      email: string;
      full_name: string;
      role: {
        id: string;
        name: string;
        permissions?: string | null;
      };
      tenant_id: string;
      tenant?: {
        id: string;
        name: string;
        absensi_mode: 'SIMPLE' | 'MULTI_SESI';
      } | null;
      has_completed_onboarding?: boolean;
      capabilities?: string[];
      created_at: string;
      updated_at: string;
    };
    token: string;
    refreshToken: string;
  };
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface RefreshTokenResponse {
  success: boolean;
  message: string;
  data: {
    token: string;
  };
}

export interface UserProfileResponse {
  success: boolean;
  message: string;
  data: {
    id: string;
    email: string;
    full_name: string;
    role: {
      id: string;
      name: string;
      permissions?: string | null;
    };
    tenant_id: string;
    tenant?: {
      id: string;
      name: string;
      absensi_mode: 'SIMPLE' | 'MULTI_SESI';
    } | null;
    has_completed_onboarding?: boolean;
    capabilities?: string[];
    created_at: string;
    updated_at: string;
  };
}

// API Functions

export async function login(
  email: string,
  password: string,
  tenant_id?: string,
  remember_me?: boolean,
  totp_code?: string
): Promise<LoginResponse> {
  const data: LoginRequest = { email, password };
  if (tenant_id) data.tenant_id = tenant_id;
  if (remember_me !== undefined) data.remember_me = remember_me;
  if (totp_code && totp_code.trim()) data.totp_code = totp_code.trim();
  return requestWithFallback<LoginResponse>('post', '/auth/login', { data });
}

export interface TwoFactorStatusResponse {
  success: boolean;
  data: {
    enabled: boolean;
    configured: boolean;
    enabledAt: string | null;
    eligible: boolean;
    staticPinEnabled?: boolean;
    staticPinUpdatedAt?: string | null;
    staticPinEligible?: boolean;
    anyEnabled?: boolean;
  };
}

export interface TwoFactorSetupResponse {
  success: boolean;
  data: {
    secret: string;
    qrDataUrl: string;
    otpauthUri: string;
  };
  message?: string;
}

export async function getTwoFactorStatus(): Promise<TwoFactorStatusResponse> {
  return requestWithFallback<TwoFactorStatusResponse>('get', '/auth/2fa/status');
}

export async function setupTwoFactor(): Promise<TwoFactorSetupResponse> {
  return requestWithFallback<TwoFactorSetupResponse>('post', '/auth/2fa/setup');
}

export async function enableTwoFactor(code: string): Promise<{ success: boolean; message: string }> {
  return requestWithFallback<{ success: boolean; message: string }>('post', '/auth/2fa/enable', { data: { code } });
}

export async function disableTwoFactor(code: string): Promise<{ success: boolean; message: string }> {
  return requestWithFallback<{ success: boolean; message: string }>('post', '/auth/2fa/disable', { data: { code } });
}

export async function setTwoFactorStaticPin(
  pin: string,
  currentPassword: string
): Promise<{ success: boolean; message: string }> {
  return requestWithFallback<{ success: boolean; message: string }>('post', '/auth/2fa/static-pin', {
    data: { pin, currentPassword },
  });
}

export async function removeTwoFactorStaticPin(
  currentPassword: string
): Promise<{ success: boolean; message: string }> {
  return requestWithFallback<{ success: boolean; message: string }>('delete', '/auth/2fa/static-pin', {
    data: { currentPassword },
  });
}

export async function getCurrentUser(): Promise<UserProfileResponse> {
  return requestWithFallback<UserProfileResponse>('get', '/auth/me');
}

export async function resendVerification(email: string): Promise<{ success: boolean; message: string } > {
  return requestWithFallback<{ success: boolean; message: string }>('post', '/auth/resend-verification', { data: { email } });
}

export async function refreshToken(refreshToken: string): Promise<RefreshTokenResponse> {
  return requestWithFallback<RefreshTokenResponse>('post', '/auth/refresh', { data: { refreshToken } });
}

// Register User
// Catatan: Sistem tidak menyediakan pendaftaran user biasa.
// Flow registrasi adalah "register tenant" (menciptakan tenant baru + admin).

// Change Password
export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface ChangePasswordResponse {
  success: boolean;
  message: string;
}

export async function changePassword(payload: ChangePasswordRequest): Promise<ChangePasswordResponse> {
  return requestWithFallback<ChangePasswordResponse>('post', '/auth/change-password', { data: payload });
}

// Register Tenant
export interface RegisterTenantInput {
  tenant_name: string;
  tenant_domain: string;
  npsn?: string;
  admin_full_name: string;
  admin_email: string;
  admin_password: string;
  admin_phone: string;
  plan_id?: string;
  alamat?: string;
  billing_cycle_months?: number; // 1, 3, 6, 12
  custom_price?: number;
  sim_model?: string;
  sim_students?: number;
  sim_desc?: string;
  academic_tier?: string;
  absensi_mode?: 'SIMPLE' | 'MULTI_SESI';
  turnstile_token?: string;
}

export interface RegisterTenantResponse {
  success: boolean;
  message: string;
}

export async function registerTenant(payload: RegisterTenantInput): Promise<RegisterTenantResponse> {
  return requestWithFallback<RegisterTenantResponse>('post', '/auth/register-tenant', { data: payload });
}

export interface RequestPasswordResetResponse {
  success: boolean;
  message: string;
}

export interface ConfirmPasswordResetResponse {
  success: boolean;
  message: string;
}

export async function requestPasswordReset(
  email: string,
  tenant_id?: string,
  turnstile_token?: string
): Promise<RequestPasswordResetResponse> {
  const data: any = { email };
  if (tenant_id) data.tenant_id = tenant_id;
  if (turnstile_token) data.turnstile_token = turnstile_token;
  return requestWithFallback<RequestPasswordResetResponse>('post', '/auth/request-password-reset', { data });
}

export async function getTurnstileConfig(): Promise<{ success: boolean; enabled: boolean; siteKey: string }> {
  return requestWithFallback<{ success: boolean; enabled: boolean; siteKey: string }>('get', '/auth/turnstile-config');
}

export async function confirmPasswordReset(token: string, new_password: string): Promise<ConfirmPasswordResetResponse> {
  return requestWithFallback<ConfirmPasswordResetResponse>('post', '/auth/confirm-password-reset', { data: { token, new_password } });
}

export interface MigrationManifest {
  format: 'absenta_migration_bundle';
  version: string;
  app_version: string;
  created_at: string;
  source_tenant: {
    id: string;
    name: string;
    npsn?: string | null;
    subdomain?: string | null;
    custom_domain?: string | null;
    status?: string | null;
  };
  options: {
    include_attendance: boolean;
    include_media: boolean;
  };
  stats: {
    total_users: number;
    total_students: number;
    total_teachers: number;
    total_classes: number;
    total_records: number;
    total_media_files: number;
    media_size_bytes: number;
  };
  checksum_sha256?: string;
}

export async function inspectInitialBundle(file: File): Promise<{ success: boolean; data: MigrationManifest; message?: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await axios.post('/auth/inspect-initial-bundle', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000
  });
  return res.data;
}

export interface RestoreInitialBundleOptions {
  cloneMode?: boolean;
  targetSubdomain?: string;
  targetName?: string;
}

export async function restoreInitialBundle(
  file: File,
  options?: RestoreInitialBundleOptions
): Promise<{ success: boolean; data: any; message?: string }> {
  const formData = new FormData();
  formData.append('file', file);
  if (options?.cloneMode) {
    formData.append('cloneMode', 'true');
  }
  if (options?.targetSubdomain) {
    formData.append('targetSubdomain', options.targetSubdomain.trim().toLowerCase());
  }
  if (options?.targetName) {
    formData.append('targetName', options.targetName.trim());
  }
  const res = await axios.post('/auth/restore-initial-bundle', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 600000 // 10 menit
  });
  return res.data;
}

export interface ImpersonateGuruResponse {
  success: boolean;
  message: string;
  data: {
    user: any;
    token: string;
    refreshToken: string;
    impersonator: {
      id: string;
      email?: string;
      name?: string;
      role?: string;
    };
  };
}

export async function impersonateGuru(guruId: string): Promise<ImpersonateGuruResponse> {
  const res = await axios.post('/auth/impersonate-guru', { guruId });
  return res.data;
}

export interface ImpersonateSiswaResponse {
  success: boolean;
  message: string;
  data: {
    user: any;
    token: string;
    refreshToken: string;
    impersonator: {
      id: string;
      email?: string;
      name?: string;
      role?: string;
    };
  };
}

export async function impersonateSiswa(siswaId: string): Promise<ImpersonateSiswaResponse> {
  const res = await axios.post('/auth/impersonate-siswa', { siswaId });
  return res.data;
}


