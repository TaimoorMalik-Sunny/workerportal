import { requiredEnv } from '@/lib/required-env';
import {
  getKeycloakIssuerUrl,
  isJwtExpired,
  parseJwtPayload,
} from '@/lib/keycloak';

// A portal session is scoped to its own realm and OIDC client. Laravel still verifies the signature.
export function isPortalTokenValid(token: string | null | undefined): boolean {
  if (!token || isJwtExpired(token, 0)) return false;
  const claims = parseJwtPayload(token) as {
    iss?: string;
    azp?: string;
  } | null;
  return (
    claims?.iss === getKeycloakIssuerUrl() &&
    claims?.azp ===
      requiredEnv(
        process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID,
        'NEXT_PUBLIC_KEYCLOAK_CLIENT_ID'
      )
  );
}

export function getPortalToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem('hec_worker_token');
    if (stored) return stored;
    const match = document.cookie.match(/(?:^|;\s*)hec_worker_token=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

let redirecting = false;
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has expired. Please sign in again.');
    this.name = 'SessionExpiredError';
  }
}

export function expireSession(): void {
  if (typeof window === 'undefined' || redirecting) return;
  redirecting = true;
  try {
    for (const key of ['hec_worker_token', 'hec_worker_user'])
      localStorage.removeItem(key);
    for (const key of [
      'kc_worker_refresh_token',
      'kc_worker_id_token',
      'hec-worker-portal:oidc',
    ])
      sessionStorage.removeItem(key);
  } catch {
    /* cookies can still be cleared */
  }
  document.cookie = 'hec_worker_token=; path=/; max-age=0; SameSite=Lax';
  if (window.location.pathname !== '/login') {
    window.location.replace(
      '/login?error=' +
        encodeURIComponent('Your session has expired. Please sign in again.')
    );
  }
}

function protectedPage(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname;
  return ['/dashboard', '/applications', '/'].some(
    (prefix) =>
      path === prefix || (prefix !== '/' && path.startsWith(prefix + '/'))
  );
}

// Only used for application API requests, never signup or Keycloak token exchange.
export async function sessionFetch(
  input: string | URL,
  init?: RequestInit
): Promise<Response> {
  if (!protectedPage()) return fetch(input, init);
  const api = new URL(
    requiredEnv(
      process.env.NEXT_PUBLIC_API_BASE_URL,
      'NEXT_PUBLIC_API_BASE_URL'
    ),
    window.location.origin
  );
  const target = new URL(input, window.location.origin);
  if (
    target.origin !== api.origin &&
    target.origin !== window.location.origin
  ) {
    throw new Error('Untrusted application API origin.');
  }
  const token = getPortalToken();
  if (!isPortalTokenValid(token)) {
    expireSession();
    throw new SessionExpiredError();
  }
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401) {
    // Do not treat a role denial or email verification requirement (403) as a lost login.
    expireSession();
    throw new SessionExpiredError();
  }
  return response;
}
