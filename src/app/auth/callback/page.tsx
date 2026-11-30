'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, ShieldCheck, AlertCircle, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { exchangeKeycloakCodeForToken, getPKCECodeVerifier } from '@/lib/keycloak';
import { mapRoleSlugToWorkflowRole } from '@/services/auth';
import { useAppStore } from '@/store/use-app-store';

function WorkerAuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setActiveRole } = useAppStore();

  const code = searchParams.get('code');
  const errorParam = searchParams.get('error');
  const errorDesc = searchParams.get('error_description');
  const state = searchParams.get('state');

  const [statusMessage, setStatusMessage] = React.useState(
    'Verifying credentials with Keycloak IAM...'
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Prevent double execution in React StrictMode
  const authProcessingRef = React.useRef(false);

  React.useEffect(() => {
    // 0. If user already has an active session (e.g. from page reload or first React mount)
    if (typeof window !== 'undefined') {
      const existingToken =
        localStorage.getItem('hec_worker_token') ||
        localStorage.getItem('hec_auth_token');
      const existingUserRaw = localStorage.getItem('hec_worker_user');
      if (existingToken && existingUserRaw) {
        try {
          const user = JSON.parse(existingUserRaw);
          if (user && user.roles) {
            const { roleType, targetPath } = mapRoleSlugToWorkflowRole(
              user.roles
            );
            setActiveRole(roleType);
            router.replace(targetPath);
            return;
          }
        } catch {
          // continue with code exchange
        }
      }
    }

    if (authProcessingRef.current) return;
    authProcessingRef.current = true;

    async function handleAuth() {
      if (errorParam) {
        setErrorMessage(
          errorDesc || errorParam || 'Keycloak authentication failed.'
        );
        return;
      }

      if (!code) {
        setErrorMessage('No authorization code received from Keycloak.');
        return;
      }

      try {
        // 1. Retrieve code_verifier from helper (checks sessionStorage, localStorage, cookies)
        const verifier = getPKCECodeVerifier();

        if (!verifier) {
          throw new Error(
            'PKCE code verifier is missing. Please return to the login page and sign in again.'
          );
        }

        setStatusMessage('Exchanging authorization code for Keycloak token...');
        const tokenRes = await exchangeKeycloakCodeForToken({
          code,
          codeVerifier: verifier,
        });

        if (!tokenRes.success || !tokenRes.tokens?.access_token) {
          // If code was already exchanged in a previous mount or parallel call, check if token was saved
          if (typeof window !== 'undefined') {
            const tokenSaved =
              localStorage.getItem('hec_worker_token') ||
              localStorage.getItem('hec_auth_token');
            const userRaw = localStorage.getItem('hec_worker_user');
            if (tokenSaved && userRaw) {
              const u = JSON.parse(userRaw);
              const { roleType, targetPath } = mapRoleSlugToWorkflowRole(
                u.roles || []
              );
              setActiveRole(roleType);
              router.replace(targetPath);
              return;
            }
          }

          throw new Error(
            tokenRes.error ||
              'Failed to exchange authorization code for session tokens.'
          );
        }

        const accessToken = tokenRes.tokens.access_token;
        const refreshToken = tokenRes.tokens.refresh_token;

        setStatusMessage('Syncing worker profile with HEC backend...');

        // 2. Validate token and synchronize with Laravel Backend
        const baseUrl =
          process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') ||
          'http://localhost:8000';

        const backendRes = await fetch(`${baseUrl}/api/v1/worker/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            access_token: accessToken,
          }),
        });

        const backendData = await backendRes.json().catch(() => ({}));

        if (!backendRes.ok || !backendData.success) {
          throw new Error(
            backendData.message ||
              'HEC Backend failed to validate worker Keycloak credentials.'
          );
        }

        // 3. Save tokens and worker profile in localStorage and cookies
        if (typeof window !== 'undefined') {
          localStorage.setItem('hec_worker_token', accessToken);
          localStorage.setItem('hec_auth_token', accessToken);
          localStorage.setItem('KEYCLOAK_TOKEN', accessToken);
          if (refreshToken) {
            localStorage.setItem('hec_worker_refresh_token', refreshToken);
          }
          if (backendData.data?.user) {
            localStorage.setItem(
              'hec_worker_user',
              JSON.stringify(backendData.data.user)
            );
          }

          const maxAge = tokenRes.tokens.expires_in || 3600;
          document.cookie = `hec_worker_token=${encodeURIComponent(accessToken)}; path=/; max-age=${maxAge}; SameSite=Lax`;
          document.cookie = `hec_auth_token=${encodeURIComponent(accessToken)}; path=/; max-age=${maxAge}; SameSite=Lax`;
          document.cookie = `KEYCLOAK_TOKEN=${encodeURIComponent(accessToken)}; path=/; max-age=${maxAge}; SameSite=Lax`;
        }

        // 4. Map worker role (e.g. Controller L1, Attestation, Scrutiny) and set active role
        const roles = backendData.data?.user?.roles || [];
        const { roleType, targetPath } = mapRoleSlugToWorkflowRole(roles);
        setActiveRole(roleType);

        // Determine destination (default to role workspace e.g. /dashboard/controller-l1)
        let destination = targetPath;
        if (state) {
          try {
            const decoded = decodeURIComponent(state);
            if (
              decoded.startsWith('/') &&
              !decoded.startsWith('//') &&
              !decoded.startsWith('/login') &&
              !decoded.startsWith('/auth') &&
              decoded !== '/dashboard'
            ) {
              destination = decoded;
            }
          } catch {
            // ignore
          }
        }

        // Clean up PKCE verifiers
        try {
          sessionStorage.removeItem('kc_code_verifier');
          sessionStorage.removeItem('kc_worker_verifier');
          localStorage.removeItem('kc_code_verifier');
          localStorage.removeItem('kc_worker_verifier');
        } catch {
          // ignore
        }
        document.cookie = 'kc_code_verifier=; path=/; max-age=0; SameSite=Lax';
        document.cookie = 'kc_worker_verifier=; path=/; max-age=0; SameSite=Lax';

        router.replace(destination);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Authentication failed';
        setErrorMessage(msg);
      }
    }

    handleAuth();
  }, [code, errorParam, errorDesc, state, router, setActiveRole]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl backdrop-blur-xl text-center">
        <div className="mx-auto mb-6 flex size-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
          <ShieldCheck className="size-8" />
        </div>

        {errorMessage ? (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-rose-400">
              <AlertCircle className="size-5" />
              <h2 className="text-lg font-bold">Authentication Error</h2>
            </div>
            <p className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-left font-mono text-xs break-all text-slate-300">
              {errorMessage}
            </p>
            <Button
              onClick={() => router.push('/login')}
              variant="outline"
              className="mt-4 w-full border-slate-700 text-white hover:bg-slate-800"
            >
              <ArrowLeft className="mr-2 size-4" /> Return to Login
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Loader2 className="mx-auto size-8 animate-spin text-emerald-400" />
            <h2 className="text-lg font-semibold tracking-tight">
              Signing into Worker Portal
            </h2>
            <p className="text-xs text-slate-400">{statusMessage}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function WorkerAuthCallbackPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
          <Loader2 className="size-8 animate-spin text-emerald-400" />
        </div>
      }
    >
      <WorkerAuthCallbackContent />
    </React.Suspense>
  );
}
