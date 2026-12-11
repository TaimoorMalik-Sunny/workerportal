'use client';
import { requiredEnv } from '@/lib/required-env';

import * as React from 'react';
import { expireSession, isPortalTokenValid } from '@/lib/portal-session';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, ShieldCheck, AlertCircle, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  exchangeKeycloakCodeForToken,
  getPKCECodeVerifier,
  isJwtExpired,
  parseJwtPayload,
} from '@/lib/keycloak';
import { mapRoleSlugToWorkflowRole, type WorkerUser } from '@/services/auth';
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
          state,
        });

        if (!tokenRes.success || !tokenRes.tokens?.access_token) {
          throw new Error(tokenRes.error || 'Keycloak token exchange failed.');
        }

        const accessToken = tokenRes.tokens.access_token;
        if (!isPortalTokenValid(accessToken)) {
          expireSession();
          throw new Error(
            'Keycloak returned an expired or invalid access token.'
          );
        }

        setStatusMessage('Establishing worker session from Keycloak claims...');

        const claims = parseJwtPayload(accessToken);
        const clientKey = requiredEnv(
          process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID,
          'NEXT_PUBLIC_KEYCLOAK_CLIENT_ID'
        );
        const kcRoles = [
          ...(claims?.realm_access?.roles || []),
          ...(claims?.resource_access?.[clientKey]?.roles || []),
        ];
        // Laravel is authoritative for the university role and membership. The
        // Workflow-Engine client roles may not be present under the portal client.
        let backendRoles: string[] = [];
        let backendUserId = 0;
        let universityId: string | null = null;
        let universityName: string | null = null;
        try {
          const baseUrl = requiredEnv(
            process.env.NEXT_PUBLIC_API_BASE_URL,
            'NEXT_PUBLIC_API_BASE_URL'
          );
          const response = await fetch(
            `${baseUrl.replace(/\/$/, '')}/api/v1/worker/profile`,
            {
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${accessToken}`,
              },
            }
          );
          if (response.status === 401) {
            expireSession();
            return;
          }
          if (response.ok) {
            const { data } = await response.json();
            backendRoles = Array.isArray(data?.roles)
              ? data.roles
                  .map(
                    (role: { slug?: string; name?: string }) =>
                      role.slug || role.name
                  )
                  .filter(Boolean)
              : [];
            backendUserId = Number(data?.id) || 0;
            universityId = data?.universities?.[0]?.id ?? null;
            universityName = data?.universities?.[0]?.name ?? null;
          }
        } catch {
          // Keep the existing token-claim fallback when the backend is unavailable.
        }
        const effectiveRoles = backendRoles.length ? backendRoles : kcRoles;
        const workerUser: WorkerUser = {
          id: backendUserId,
          university_id: universityId,
          university_name: universityName,
          keycloak_id: claims?.sub,
          full_name:
            claims?.name || claims?.preferred_username || 'HEC Officer',
          email: claims?.email || '',
          username: claims?.preferred_username || 'worker',
          portal: 'worker',
          roles: effectiveRoles,
          permissions: [],
          password_change_required: false,
        };

        // Save tokens and worker profile in localStorage, sessionStorage, and cookies
        if (typeof window !== 'undefined') {
          localStorage.setItem('hec_worker_token', accessToken);
          localStorage.setItem('hec_worker_user', JSON.stringify(workerUser));
          if (tokenRes.tokens.refresh_token) {
            sessionStorage.setItem(
              'kc_worker_refresh_token',
              tokenRes.tokens.refresh_token
            );
          }
          if (tokenRes.tokens.id_token) {
            sessionStorage.setItem(
              'kc_worker_id_token',
              tokenRes.tokens.id_token
            );
          }

          const maxAge = tokenRes.tokens.expires_in || 3600;
          document.cookie = `hec_worker_token=${encodeURIComponent(accessToken)}; path=/; max-age=${maxAge}; SameSite=Lax`;
        }

        let roleType: ReturnType<typeof mapRoleSlugToWorkflowRole>['roleType'] =
          'ROLE_HEC_MANAGER';
        let targetPath = '/dashboard/manager?tab=overview';
        try {
          const mapped = mapRoleSlugToWorkflowRole(effectiveRoles);
          roleType = mapped.roleType;
          targetPath = mapped.targetPath;
        } catch {
          // Default to manager overview in Phase 1 if Keycloak user has no role claim mapped yet
        }
        setActiveRole(roleType);
        const returnUrl =
          tokenRes.returnUrl === '/dashboard'
            ? targetPath
            : tokenRes.returnUrl || targetPath;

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
        document.cookie =
          'kc_worker_verifier=; path=/; max-age=0; SameSite=Lax';

        router.replace(returnUrl);
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Authentication failed';
        setErrorMessage(msg);
      }
    }

    handleAuth();
  }, [code, errorParam, errorDesc, state, router, setActiveRole]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center shadow-2xl backdrop-blur-xl">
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
