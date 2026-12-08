import { RoleType } from '@/types/workflow';
import {
  getKeycloakLogoutUrl,
  isJwtExpired,
  refreshKeycloakToken,
} from '@/lib/keycloak';

export interface WorkerUser {
  id: number;
  keycloak_id?: string;
  full_name: string;
  email: string;
  username: string;
  portal: string;
  roles: string[];
  permissions: string[];
  password_change_required: boolean;
  university_id?: string | null;
  university_name?: string | null;
  university_code?: string | null;
  digital_wallet?: string | null;
  wallet_status?: string;
}

export interface WorkerAuthResponse {
  success: boolean;
  message?: string;
  password_change_required?: boolean;
  data?: {
    user: WorkerUser;
    token?: {
      access_token: string;
      expires_in: number;
      refresh_token?: string;
      token_type?: string;
    };
    password_change_required?: boolean;
  };
  error?: string;
}

/**
 * Maps backend role slugs to the frontend RoleType for workspace routing.
 */
export function mapRoleSlugToWorkflowRole(roles: string[]): {
  roleType: RoleType;
  targetPath: string;
} {
  const normalized = roles.map((r) => r.toLowerCase().replace(/\s+/g, '-'));

  const hasScrutiny = normalized.some(
    (r) => r.includes('scrutiny') || r === 'scruitiny'
  );
  const hasAttestation = normalized.some((r) => r.includes('attestation'));
  const hasL1 = normalized.some(
    (r) => r.includes('controller-l1') || r.includes('controller_l1')
  );
  const hasL2 = normalized.some(
    (r) => r.includes('controller-l2') || r.includes('controller_l2')
  );
  const hasManager = normalized.some(
    (r) =>
      r.includes('manager') ||
      r.includes('director') ||
      r.includes('evaluator') ||
      r.includes('case-worker')
  );

  // Dual role when user has multiple operational clearance roles
  if ((hasScrutiny && hasAttestation) || (hasL1 && hasL2)) {
    return { roleType: 'ROLE_DUAL_STAFF', targetPath: '/dashboard/dual-role' };
  }

  if (hasScrutiny) {
    return { roleType: 'ROLE_HEC_SCRUTINY', targetPath: '/dashboard/scrutiny' };
  }

  if (hasAttestation) {
    return {
      roleType: 'ROLE_HEC_ATTESTATION',
      targetPath: '/dashboard/attestation',
    };
  }

  if (hasL1) {
    return {
      roleType: 'ROLE_CONTROLLER_L1',
      targetPath: '/dashboard/controller-l1',
    };
  }

  if (hasL2) {
    return {
      roleType: 'ROLE_CONTROLLER_L2',
      targetPath: '/dashboard/controller-l2',
    };
  }

  if (hasManager) {
    return {
      roleType: 'ROLE_HEC_MANAGER',
      targetPath: '/dashboard/manager?tab=overview',
    };
  }

  throw new Error(
    'No authorized worker workspace is assigned to this account.'
  );
}

/**
 * Client cookie helper
 */
export function setClientCookie(name: string, value: string, maxAge = 86400) {
  if (typeof document !== 'undefined') {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
  }
}

export function clearClientCookie(name: string) {
  if (typeof document !== 'undefined') {
    document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
  }
}

/**
 * Persist worker session to localStorage and cookies
 */
export function setWorkerSession(user: WorkerUser, token?: string) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('hec_worker_user', JSON.stringify(user));
    if (token) {
      localStorage.setItem('hec_worker_token', token);
      setClientCookie('hec_worker_token', token);
    }
  }
}

/**
 * Retrieve stored user
 */
export function getStoredUser(): WorkerUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('hec_worker_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WorkerUser;
  } catch {
    return null;
  }
}

/**
 * Retrieve stored token
 */
export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('hec_worker_token');
}

/**
 * Ensure the worker access token is fresh; renews with refresh_token if expiring.
 */
export async function ensureFreshWorkerToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const current = localStorage.getItem('hec_worker_token');
  if (current && !isJwtExpired(current, 60)) {
    return current;
  }

  const refreshToken = sessionStorage.getItem('kc_worker_refresh_token');
  if (!refreshToken) {
    return null;
  }

  const refreshed = await refreshKeycloakToken(refreshToken);
  if (
    !refreshed.success ||
    !refreshed.tokens?.access_token ||
    isJwtExpired(refreshed.tokens.access_token, 0)
  ) {
    return null;
  }

  const accessToken = refreshed.tokens.access_token;
  localStorage.setItem('hec_worker_token', accessToken);
  if (refreshed.tokens.refresh_token) {
    sessionStorage.setItem(
      'kc_worker_refresh_token',
      refreshed.tokens.refresh_token
    );
  }
  if (refreshed.tokens.id_token) {
    sessionStorage.setItem('kc_worker_id_token', refreshed.tokens.id_token);
  }
  const maxAge = refreshed.tokens.expires_in || 3600;
  setClientCookie('hec_worker_token', accessToken, maxAge);
  return accessToken;
}

/**
 * Log out worker, clear local state, and end Keycloak SSO session.
 */
export async function logoutWorker() {
  if (typeof window !== 'undefined') {
    const idTokenHint =
      sessionStorage.getItem('kc_worker_id_token') || undefined;
    localStorage.removeItem('hec_worker_user');
    localStorage.removeItem('hec_worker_token');
    sessionStorage.removeItem('kc_worker_refresh_token');
    sessionStorage.removeItem('kc_worker_id_token');
    sessionStorage.removeItem('hec-worker-portal:oidc');
    clearClientCookie('hec_worker_token');
    const postLogoutRedirectUri =
      process.env.NEXT_PUBLIC_KEYCLOAK_POST_LOGOUT_REDIRECT_URI ||
      `${window.location.origin}/login?logged_out=1`;
    window.location.assign(
      getKeycloakLogoutUrl({ idTokenHint, postLogoutRedirectUri })
    );
  }
}

/**
 * Generates random base64url string for PKCE code_verifier.
 */
export {
  generateRandomString,
  generateCodeChallenge,
  getPKCECodeVerifier as getWorkerPKCEVerifier,
} from '@/lib/keycloak';
export { initiateKeycloakLogin as initiateWorkerKeycloakLogin } from '@/lib/keycloak';
