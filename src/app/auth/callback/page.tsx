'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, ShieldCheck, AlertCircle, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { exchangeKeycloakCodeForToken } from '@/lib/keycloak';

function WorkerAuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const code = searchParams.get('code');
  const errorParam = searchParams.get('error');
  const errorDesc = searchParams.get('error_description');
  const state = searchParams.get('state');

  const [statusMessage, setStatusMessage] = React.useState(
    'Verifying credentials with Keycloak IAM...'
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    let isCancelled = false;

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
        // 1. Retrieve code_verifier from sessionStorage or cookie
        let verifier: string | undefined;
        try {
          verifier = sessionStorage.getItem('kc_code_verifier') || undefined;
        } catch {
          // ignore
        }
        if (!verifier && typeof document !== 'undefined') {
          const match = document.cookie.match(/(?:^|;\s*)kc_code_verifier=([^;]*)/);
          if (match) {
            verifier = decodeURIComponent(match[1]);
          }
        }

        setStatusMessage('Exchanging authorization code for Keycloak token...');
        const tokenRes = await exchangeKeycloakCodeForToken({
          code,
          codeVerifier: verifier,
        });

        if (!tokenRes.success || !tokenRes.tokens?.access_token) {
          throw new Error(
            tokenRes.error || 'Failed to exchange authorization code for token.'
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

        if (isCancelled) return;

        // Determine destination
        let returnUrl = '/dashboard';
        if (state) {
          try {
            const decoded = decodeURIComponent(state);
            if (
              decoded.startsWith('/') &&
              !decoded.startsWith('//') &&
              !decoded.startsWith('/login') &&
              !decoded.startsWith('/auth')
            ) {
              returnUrl = decoded;
            }
          } catch {
            // ignore
          }
        }

        router.replace(returnUrl);
      } catch (err: unknown) {
        if (isCancelled) return;
        const msg = err instanceof Error ? err.message : 'Authentication failed';
        setErrorMessage(msg);
      }
    }

    handleAuth();

    return () => {
      isCancelled = true;
    };
  }, [code, errorParam, errorDesc, state, router]);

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
