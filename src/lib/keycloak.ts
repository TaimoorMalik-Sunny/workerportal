/**
 * Keycloak OpenID Connect & PKCE Security Helper for HEC-Worker-Portal
 */

export interface KeycloakTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_expires_in?: number;
  refresh_token?: string;
  token_type: string;
  id_token?: string;
  scope?: string;
  session_state?: string;
  error?: string;
  error_description?: string;
}

export function getKeycloakIssuerUrl(): string {
  const baseUrl =
    process.env.NEXT_PUBLIC_KEYCLOAK_URL || 'http://10.179.1.101:8081';
  const realm =
    process.env.NEXT_PUBLIC_KEYCLOAK_REALM || 'hec-admin';
  return `${baseUrl.replace(/\/+$/, '')}/realms/${realm}`;
}

export function generateRandomString(length = 64): string {
  const charset =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  if (
    typeof window !== 'undefined' &&
    window.crypto &&
    window.crypto.getRandomValues
  ) {
    const values = new Uint8Array(length);
    window.crypto.getRandomValues(values);
    let result = '';
    for (let i = 0; i < length; i++) {
      result += charset[values[i] % charset.length];
    }
    return result;
  }
  let result = '';
  for (let i = 0; i < length; i++) {
    result += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return result;
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const hash = await window.crypto.subtle.digest('SHA-256', data);
    const bytes = new Uint8Array(hash);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  return verifier;
}

export function getKeycloakLoginUrl(options: {
  codeChallenge?: string;
  state?: string;
  loginHint?: string;
}): string {
  const issuerUrl = getKeycloakIssuerUrl();
  const clientId =
    process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID || 'hec-worker-portal';
  const redirectUri =
    process.env.NEXT_PUBLIC_KEYCLOAK_REDIRECT_URI ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/auth/callback`
      : 'http://localhost:3002/auth/callback');

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: redirectUri,
  });

  if (options.codeChallenge) {
    params.set('code_challenge', options.codeChallenge);
    params.set('code_challenge_method', 'S256');
  }

  if (options.state) {
    params.set('state', options.state);
  }

  if (options.loginHint) {
    params.set('login_hint', options.loginHint);
  }

  return `${issuerUrl}/protocol/openid-connect/auth?${params.toString()}`;
}

export function getPKCECodeVerifier(): string | undefined {
  if (typeof window === 'undefined') return undefined;

  try {
    const sVal =
      sessionStorage.getItem('kc_code_verifier') ||
      sessionStorage.getItem('kc_worker_verifier');
    if (sVal) return sVal;
  } catch {
    // ignore
  }

  try {
    const lVal =
      localStorage.getItem('kc_code_verifier') ||
      localStorage.getItem('kc_worker_verifier');
    if (lVal) return lVal;
  } catch {
    // ignore
  }

  if (typeof document !== 'undefined') {
    const match = document.cookie.match(
      /(?:^|;\s*)(?:kc_code_verifier|kc_worker_verifier)=([^;]*)/
    );
    if (match) return decodeURIComponent(match[1]);
  }

  return undefined;
}

export async function initiateKeycloakLogin(options?: {
  callbackUrl?: string;
  loginHint?: string;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  const callbackUrl = options?.callbackUrl || '/dashboard';
  const verifier = generateRandomString(64);
  const challenge = await generateCodeChallenge(verifier);

  // Store code_verifier in cookies, sessionStorage, and localStorage
  document.cookie = `kc_code_verifier=${encodeURIComponent(verifier)}; path=/; max-age=600; SameSite=Lax`;
  document.cookie = `kc_worker_verifier=${encodeURIComponent(verifier)}; path=/; max-age=600; SameSite=Lax`;

  try {
    sessionStorage.setItem('kc_code_verifier', verifier);
    sessionStorage.setItem('kc_worker_verifier', verifier);
    sessionStorage.setItem('kc_return_url', callbackUrl);
    sessionStorage.setItem('kc_worker_return_url', callbackUrl);
  } catch {
    // ignore
  }

  try {
    localStorage.setItem('kc_code_verifier', verifier);
    localStorage.setItem('kc_worker_verifier', verifier);
    localStorage.setItem('kc_return_url', callbackUrl);
    localStorage.setItem('kc_worker_return_url', callbackUrl);
  } catch {
    // ignore
  }

  const loginUrl = getKeycloakLoginUrl({
    codeChallenge: challenge,
    state: encodeURIComponent(callbackUrl),
    loginHint: options?.loginHint,
  });

  window.location.href = loginUrl;
}

export async function exchangeKeycloakCodeForToken(options: {
  code: string;
  codeVerifier?: string;
}): Promise<{
  success: boolean;
  tokens?: KeycloakTokenResponse;
  error?: string;
}> {
  const issuerUrl = getKeycloakIssuerUrl();
  const clientId =
    process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID || 'hec-worker-portal';
  const redirectUri =
    process.env.NEXT_PUBLIC_KEYCLOAK_REDIRECT_URI ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/auth/callback`
      : 'http://localhost:3002/auth/callback');

  const resolvedVerifier =
    options.codeVerifier || getPKCECodeVerifier() || '';

  if (!resolvedVerifier) {
    return {
      success: false,
      error:
        'PKCE code verifier is missing. Please initiate login again from the login page.',
    };
  }

  const bodyParams = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    code: options.code,
    redirect_uri: redirectUri,
    code_verifier: resolvedVerifier,
  });

  try {
    const res = await fetch(`${issuerUrl}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: bodyParams.toString(),
    });

    const data = (await res.json()) as KeycloakTokenResponse;

    if (!res.ok || data.error) {
      return {
        success: false,
        error:
          data.error_description ||
          data.error ||
          'Failed to exchange authorization code for tokens.',
      };
    }

    return {
      success: true,
      tokens: data,
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Network error contacting Keycloak';
    return {
      success: false,
      error: `Could not exchange token with Keycloak (${issuerUrl}): ${message}`,
    };
  }
}
