import { requiredEnv } from '@/lib/required-env';
/** Authorization Code + PKCE. Tokens are never accepted from redirect URL fragments. */
export interface KeycloakTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  token_type: string;
  error?: string;
  error_description?: string;
}
interface LoginTransaction {
  state: string;
  verifier: string;
  redirectUri: string;
  returnUrl: string;
  createdAt: number;
}
const transactionKey = 'hec-worker-portal:oidc';
const exchanges = new Map<string, Promise<TokenExchange>>();
type TokenExchange = {
  success: boolean;
  tokens?: KeycloakTokenResponse;
  error?: string;
  returnUrl?: string;
};

export function getKeycloakIssuerUrl(): string {
  const base = requiredEnv(
    process.env.NEXT_PUBLIC_KEYCLOAK_URL,
    'NEXT_PUBLIC_KEYCLOAK_URL'
  );
  const realm = requiredEnv(
    process.env.NEXT_PUBLIC_KEYCLOAK_REALM,
    'NEXT_PUBLIC_KEYCLOAK_REALM'
  );
  return base.replace(/\/+$/, '') + '/realms/' + realm;
}
function clientId(): string {
  return requiredEnv(
    process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID,
    'NEXT_PUBLIC_KEYCLOAK_CLIENT_ID'
  );
}
function redirectUri(): string {
  return requiredEnv(
    process.env.NEXT_PUBLIC_KEYCLOAK_REDIRECT_URI,
    'NEXT_PUBLIC_KEYCLOAK_REDIRECT_URI'
  );
}
export function safeReturnUrl(value = '/dashboard'): string {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
    return '/dashboard';
  const url = new URL(value, 'https://portal.invalid');
  return url.origin === 'https://portal.invalid' &&
    !/^\/(login|auth)(\/|$)/.test(url.pathname)
    ? url.pathname + url.search
    : '/dashboard';
}
export function generateRandomString(length = 64): string {
  if (!globalThis.crypto?.getRandomValues)
    throw new Error(
      'Secure browser crypto is required. Use HTTPS or localhost.'
    );
  const bytes = crypto.getRandomValues(new Uint8Array(Math.ceil(length / 2)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length);
}
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const bytes = new TextEncoder().encode(verifier);
  // SubtleCrypto is unavailable on private HTTP QA origins. Keep S256
  // with a local SHA-256 implementation; never use plain PKCE.
  const hash = globalThis.crypto?.subtle
    ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    : (await import('@noble/hashes/sha2.js')).sha256(bytes);
  return btoa(String.fromCharCode(...hash))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
export function getKeycloakLoginUrl(options: {
  codeChallenge?: string;
  state?: string;
  loginHint?: string;
  action?: 'register';
}): string {
  const params = new URLSearchParams({
    client_id: clientId(),
    response_type: 'code',
    response_mode: 'query',
    scope: 'openid profile email roles',
    redirect_uri: redirectUri(),
  });
  if (options.codeChallenge) {
    params.set('code_challenge', options.codeChallenge);
    params.set('code_challenge_method', 'S256');
  }
  if (options.state) params.set('state', options.state);
  if (options.loginHint) params.set('login_hint', options.loginHint);
  return (
    getKeycloakIssuerUrl() +
    '/protocol/openid-connect/' +
    (options.action === 'register' ? 'registrations' : 'auth') +
    '?' +
    params
  );
}
export function getPKCECodeVerifier(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return (
      JSON.parse(
        sessionStorage.getItem(transactionKey) || 'null'
      ) as LoginTransaction | null
    )?.verifier;
  } catch {
    return undefined;
  }
}
export async function initiateKeycloakLogin(options?: {
  callbackUrl?: string;
  loginHint?: string;
  action?: 'register';
}): Promise<void> {
  if (typeof window === 'undefined') return;
  const verifier = generateRandomString();
  const challenge = await generateCodeChallenge(verifier);
  const state = generateRandomString();
  const transaction: LoginTransaction = {
    verifier,
    state,
    redirectUri: redirectUri(),
    returnUrl: safeReturnUrl(options?.callbackUrl),
    createdAt: Date.now(),
  };
  sessionStorage.setItem(transactionKey, JSON.stringify(transaction));
  window.location.assign(
    getKeycloakLoginUrl({
      codeChallenge: challenge,
      state,
      loginHint: options?.loginHint,
      action: options?.action,
    })
  );
}
export async function exchangeKeycloakCodeForToken(options: {
  code: string;
  state?: string | null;
  codeVerifier?: string;
}): Promise<TokenExchange> {
  const key = options.code + ':' + options.state;
  if (exchanges.has(key)) return exchanges.get(key)!;
  const exchange = async (): Promise<TokenExchange> => {
    try {
      const transaction = JSON.parse(
        sessionStorage.getItem(transactionKey) || 'null'
      ) as LoginTransaction | null;
      if (
        !transaction ||
        !options.state ||
        options.state !== transaction.state ||
        Date.now() - transaction.createdAt > 600000 ||
        !transaction.verifier ||
        typeof transaction.createdAt !== 'number' ||
        !Number.isFinite(transaction.createdAt) ||
        transaction.createdAt > Date.now()
      ) {
        throw new Error(
          'Login state is missing, expired or does not match. Start sign-in again.'
        );
      }
      sessionStorage.removeItem(transactionKey);
      window.history.replaceState(null, '', window.location.pathname);
      const response = await fetch(
        getKeycloakIssuerUrl() + '/protocol/openid-connect/token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId(),
            code: options.code,
            code_verifier: transaction.verifier,
            redirect_uri: transaction.redirectUri,
          }),
        }
      );
      const tokens = (await response.json()) as KeycloakTokenResponse;
      if (
        !response.ok ||
        !tokens.access_token ||
        tokens.token_type?.toLowerCase() !== 'bearer'
      )
        throw new Error(
          tokens.error_description || 'Keycloak token exchange failed.'
        );
      return {
        success: true,
        tokens,
        returnUrl: safeReturnUrl(transaction.returnUrl),
      };
    } catch (error: unknown) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Authentication failed.',
      };
    }
  };
  const pending = exchange();
  exchanges.set(key, pending);
  return pending;
}

export interface KeycloakJwtPayload {
  exp?: number;
  iat?: number;
  sub?: string;
  preferred_username?: string;
  email?: string;
  name?: string;
  realm_access?: { roles?: string[] };
  resource_access?: Record<string, { roles?: string[] }>;
}

export function parseJwtPayload(token: string): KeycloakJwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      '='
    );
    const jsonPayload =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(jsonPayload) as KeycloakJwtPayload;
  } catch {
    return null;
  }
}

export function isJwtExpired(token: string, skewSeconds = 30): boolean {
  const payload = parseJwtPayload(token);
  if (
    !payload ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp)
  ) {
    return true;
  }
  return payload.exp <= Math.floor(Date.now() / 1000) + skewSeconds;
}

export async function refreshKeycloakToken(
  refreshToken: string
): Promise<TokenExchange> {
  try {
    const response = await fetch(
      getKeycloakIssuerUrl() + '/protocol/openid-connect/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: clientId(),
          refresh_token: refreshToken,
        }),
      }
    );
    const tokens = (await response.json()) as KeycloakTokenResponse;
    if (
      !response.ok ||
      !tokens.access_token ||
      tokens.token_type?.toLowerCase() !== 'bearer'
    ) {
      return {
        success: false,
        error: tokens.error_description || 'Keycloak token refresh failed.',
      };
    }
    return { success: true, tokens };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Token refresh failed.',
    };
  }
}

export function getKeycloakLogoutUrl(options?: {
  idTokenHint?: string;
  postLogoutRedirectUri?: string;
}): string {
  const params = new URLSearchParams({
    client_id: clientId(),
  });
  if (options?.postLogoutRedirectUri) {
    params.set('post_logout_redirect_uri', options.postLogoutRedirectUri);
  }
  if (options?.idTokenHint) {
    params.set('id_token_hint', options.idTokenHint);
  }
  return (
    getKeycloakIssuerUrl() +
    '/protocol/openid-connect/logout?' +
    params.toString()
  );
}
