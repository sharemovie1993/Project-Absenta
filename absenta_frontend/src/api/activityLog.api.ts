import { requestWithFallback } from './apiUtils';

export type ActivityLogCategory = 'ALL' | 'WRITE' | 'AUTH' | 'VIEW';

export interface ActivityLogItem {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  description: string;
  metadata?: Record<string, any> | null;
  created_at: string;
  user: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface ActivityLogSummary {
  today_count: number;
  write_today_count: number;
  auth_today_count: number;
  view_today_count: number;
}

export interface ActivityLogResponse {
  success: boolean;
  message: string;
  data: {
    logs: ActivityLogItem[];
    summary?: ActivityLogSummary;
    pagination: {
      total: number;
      page: number;
      limit: number;
      total_pages: number;
    };
  };
}

export const getTenantActivityLogs = async (params: {
  page?: number;
  limit?: number;
  user_id?: string;
  action?: string;
  category?: ActivityLogCategory;
  date_from?: string;
  date_to?: string;
  search?: string;
}): Promise<ActivityLogResponse> => {
  return requestWithFallback<ActivityLogResponse>('get', '/activity-logs', {
    params
  });
};

export interface ActiveUserItem {
  user_id: string;
  name: string;
  email: string;
  no_hp?: string | null;
  role: string;
  last_action: string;
  last_activity: string;
}

export interface ActiveUsersResponse {
  success: boolean;
  data: {
    count: number;
    users: ActiveUserItem[];
    window_minutes: number;
  };
}

export const getActiveOnlineUsers = async (): Promise<ActiveUsersResponse> => {
  return requestWithFallback<ActiveUsersResponse>('get', '/activity-logs/active-users');
};

export const sendWaLogoutWarning = async (payload: {
  user_id?: string;
  phone?: string;
  name?: string;
  is_bulk?: boolean;
  target_users?: Array<{ user_id?: string; phone?: string; no_hp?: string; name?: string }>;
}): Promise<{ success: boolean; message: string; data?: any }> => {
  return requestWithFallback('post', '/activity-logs/send-logout-wa', { data: payload });
};

export interface TenantActiveLockout {
  lockoutKey: string;
  ipAddress: string;
  identifier: string;
  maskedIdentifier: string;
  attempts: number;
  domain: string;
  lockedAt: string;
  expiresAt: string;
  remainingMinutes: number;
}

export interface TenantSecurityEvent {
  id: string;
  action: string;
  createdAt: string;
  ipAddress: string;
  identifier: string;
  domain: string;
  reason: string;
  attempts?: number;
  actorName: string | null;
}

export interface TenantBlockedIp {
  ipAddress: string;
  reason: string;
  blockedAt: string;
  expiresAt: string;
  remainingMinutes: number;
  blockedByName: string;
}

export interface TenantActiveSession {
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  deviceHint: string;
  sessionCount: number;
  lastActivityAt: string;
  isOnlineNow: boolean;
}

export interface TenantTwoFactorUser {
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  enabledAt: string | null;
}

export interface TenantSecurityCenterResponse {
  success: boolean;
  data: {
    summary: {
      activeLockoutsCount: number;
      blockedIpsCount: number;
      activeSessionsCount: number;
      failed24h: number;
      locked24h: number;
      incidents7d: number;
      uniqueIpsCount: number;
    };
    protections: {
      bruteForceThreshold: number;
      lockoutDurationMinutes: number;
      loginRateLimitPerMinute: number;
      publicPortalRateLimitPerMinute: number;
      cloudflareRealIpEnabled: boolean;
      newLoginWaAlertEnabled?: boolean;
    };
    activeLockouts: TenantActiveLockout[];
    blockedIps: TenantBlockedIp[];
    activeSessions: TenantActiveSession[];
    twoFactorUsers?: TenantTwoFactorUser[];
    recentEvents: TenantSecurityEvent[];
  };
}

export const getTenantSecurityCenter = async (): Promise<TenantSecurityCenterResponse> => {
  return requestWithFallback<TenantSecurityCenterResponse>('get', '/activity-logs/security-center');
};

export const unlockTenantLoginLockout = async (
  lockoutKey: string
): Promise<{ success: boolean; message: string }> => {
  return requestWithFallback('post', '/activity-logs/security-center/unlock', {
    data: { lockoutKey },
  });
};

export const blockTenantIp = async (payload: {
  ipAddress: string;
  reason?: string;
  durationHours?: number;
}): Promise<{ success: boolean; message: string; data?: TenantBlockedIp }> => {
  return requestWithFallback('post', '/activity-logs/security-center/block-ip', {
    data: payload,
  });
};

export const unblockTenantIp = async (
  ipAddress: string
): Promise<{ success: boolean; message: string }> => {
  return requestWithFallback('post', '/activity-logs/security-center/unblock-ip', {
    data: { ipAddress },
  });
};

export const forceLogoutTenantUser = async (
  userId: string
): Promise<{ success: boolean; message: string }> => {
  return requestWithFallback('post', '/activity-logs/security-center/force-logout', {
    data: { userId },
  });
};

export const resetTenantUserTwoFactor = async (
  userId: string
): Promise<{ success: boolean; message: string }> => {
  return requestWithFallback('post', '/activity-logs/security-center/reset-2fa', {
    data: { userId },
  });
};

export interface TurnstileAdminConfigResponse {
  success: boolean;
  data: {
    enabled: boolean;
    siteKey: string;
    secretKeyMasked: string;
    configured: boolean;
  };
}

export const getSecurityCenterTurnstile = async (): Promise<TurnstileAdminConfigResponse> => {
  return requestWithFallback<TurnstileAdminConfigResponse>('get', '/activity-logs/security-center/turnstile');
};

export const saveSecurityCenterTurnstile = async (payload: {
  siteKey: string;
  secretKey?: string;
}): Promise<{ success: boolean; message: string }> => {
  return requestWithFallback('post', '/activity-logs/security-center/turnstile', { data: payload });
};

export const toggleNewLoginWaAlert = async (
  enabled: boolean
): Promise<{ success: boolean; enabled: boolean; message: string }> => {
  return requestWithFallback('post', '/activity-logs/security-center/new-login-alert', {
    data: { enabled },
  });
};
