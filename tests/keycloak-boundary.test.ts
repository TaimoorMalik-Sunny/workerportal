import { webcrypto } from 'node:crypto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  generateCodeChallenge,
  exchangeKeycloakCodeForToken,
  getKeycloakLogoutUrl,
  isJwtExpired,
  refreshKeycloakToken,
  safeReturnUrl,
} from '@/lib/keycloak';
import { middleware } from '@/middleware';

function makeJwt(expOffsetSeconds = 300): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', typ: 'JWT' })
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'worker-123',
      exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
      preferred_username: 'hec-worker',
    })
  ).toString('base64url');
  return `${header}.${payload}.signature`;
}

describe('Keycloak callback boundary', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal('crypto', webcrypto);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('uses the RFC 7636 S256 challenge', async () => {
    expect(
      await generateCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')
    ).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
  it('uses the same RFC 7636 S256 challenge on HTTP without SubtleCrypto', async () => {
    vi.stubGlobal('crypto', {
      getRandomValues: webcrypto.getRandomValues.bind(webcrypto),
    });
    expect(
      await generateCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')
    ).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
  it('uses the public portal origin for protected-page redirects on Docker', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://10.179.1.105:3002');
    try {
      const response = middleware(
        new NextRequest('http://0.0.0.0:3002/dashboard/manager')
      );
      const location = new URL(response.headers.get('location')!);
      expect(location.origin).toBe('http://10.179.1.105:3002');
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('callbackUrl')).toBe(
        '/dashboard/manager'
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it.each([
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/login',
    '/auth/callback',
  ])('rejects unsafe return target %s', (value) => {
    expect(safeReturnUrl(value)).toBe('/dashboard');
  });
  it('rejects mismatched state before contacting Keycloak', async () => {
    sessionStorage.setItem(
      'hec-worker-portal:oidc',
      JSON.stringify({
        state: 'original',
        verifier: 'proof',
        createdAt: Date.now(),
        redirectUri: 'http://localhost/auth/callback',
      })
    );
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(
      (
        await exchangeKeycloakCodeForToken({
          code: 'bad-state',
          state: 'attacker',
        })
      ).success
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects an expired transaction', async () => {
    sessionStorage.setItem(
      'hec-worker-portal:oidc',
      JSON.stringify({
        state: 'expired',
        verifier: 'proof',
        createdAt: Date.now() - 700000,
      })
    );
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(
      (
        await exchangeKeycloakCodeForToken({
          code: 'expired',
          state: 'expired',
        })
      ).success
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('exchanges a code once using the stored verifier and redirect URI', async () => {
    sessionStorage.setItem(
      'hec-worker-portal:oidc',
      JSON.stringify({
        state: 'valid',
        verifier: 'stored-proof',
        createdAt: Date.now(),
        redirectUri: 'http://localhost/registered-callback',
        returnUrl: '/dashboard?tab=mine',
      })
    );
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'test-access',
        token_type: 'Bearer',
        expires_in: 300,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const results = await Promise.all([
      exchangeKeycloakCodeForToken({ code: 'valid-code', state: 'valid' }),
      exchangeKeycloakCodeForToken({ code: 'valid-code', state: 'valid' }),
    ]);
    expect(results[0].success).toBe(true);
    expect(results[0].returnUrl).toBe('/dashboard?tab=mine');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(body.get('code_verifier')).toBe('stored-proof');
    expect(body.get('redirect_uri')).toBe(
      'http://localhost/registered-callback'
    );
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(sessionStorage.getItem('hec-worker-portal:oidc')).toBeNull();
  });
  it('detects valid vs expired JWTs and refreshes tokens via Keycloak', async () => {
    expect(isJwtExpired(makeJwt(300), 0)).toBe(false);
    expect(isJwtExpired(makeJwt(-10), 0)).toBe(true);
    const fresh = makeJwt(600);
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: fresh,
        token_type: 'Bearer',
        expires_in: 600,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await refreshKeycloakToken('refresh-token-1');
    expect(res.success).toBe(true);
    expect(res.tokens?.access_token).toBe(fresh);
    const body = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('refresh-token-1');
  });
  it('builds Keycloak end_session_endpoint logout URL', () => {
    const url = new URL(
      getKeycloakLogoutUrl({
        idTokenHint: 'id-123',
        postLogoutRedirectUri: 'http://localhost:3002/login?logged_out=1',
      })
    );
    expect(url.pathname).toContain('/protocol/openid-connect/logout');
    expect(url.searchParams.get('id_token_hint')).toBe('id-123');
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(
      'http://localhost:3002/login?logged_out=1'
    );
  });
  it('redirects unauthenticated or expired protected route requests to /login', () => {
    const unauth = middleware(
      new NextRequest('http://localhost:3002/dashboard/manager')
    );
    expect(new URL(unauth.headers.get('location')!).pathname).toBe('/login');

    const expired = middleware(
      new NextRequest('http://localhost:3002/dashboard/manager', {
        headers: { Cookie: `hec_worker_token=${makeJwt(-60)}` },
      })
    );
    expect(new URL(expired.headers.get('location')!).pathname).toBe('/login');
    expect(expired.cookies.get('hec_worker_token')?.value).toBe('');
  });
});
