'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck, ArrowRight, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card';
import { initiateWorkerKeycloakLogin } from '@/services/auth';

function WorkerLoginForm() {
  const params = useSearchParams();
  const callbackUrl = params.get('callbackUrl') || '/dashboard';
  const queryError = params.get('error');
  const loggedOut = params.get('logged_out') === '1';
  const [error, setError] = React.useState<string | null>(queryError);
  const [loading, setLoading] = React.useState(false);
  const started = React.useRef(false);
  const signIn = React.useCallback(async () => {
    setLoading(true);
    try {
      await initiateWorkerKeycloakLogin({ callbackUrl });
    } catch (reason: unknown) {
      setLoading(false);
      setError(
        reason instanceof Error ? reason.message : 'Unable to open Keycloak.'
      );
    }
  }, [callbackUrl]);
  React.useEffect(() => {
    if (!queryError && !loggedOut && !started.current) {
      started.current = true;
      void signIn();
    }
  }, [queryError, loggedOut, signIn]);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-[#173e81] to-[#0d2a55] p-4 text-slate-100">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <ShieldCheck className="mx-auto size-10 text-teal-400" />
          <h1 className="mt-3 text-2xl font-bold">
            Worker &amp; Officer Portal
          </h1>
          <p className="mt-2 text-xs text-slate-300">
            Higher Education Commission, Pakistan
          </p>
        </div>
        <Card className="border-slate-700/60 bg-white/95 text-slate-900 shadow-2xl">
          <CardHeader>
            <CardTitle>Sign In to Operations Workspace</CardTitle>
            <CardDescription>Keycloak IAM SSO Authentication</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">
              Continue to Keycloak to enter your official credentials and
              complete any required account actions.
            </p>
            {error && (
              <p role="alert" className="flex gap-2 text-sm text-red-600">
                <AlertCircle className="size-4 shrink-0" />
                {error}
              </p>
            )}
            <Button
              disabled={loading}
              className="w-full bg-[#173e81] text-white hover:bg-[#0d2a55]"
              onClick={() => void signIn()}
            >
              {loading ? 'Opening Keycloak...' : 'Continue to Keycloak'}
              <ArrowRight className="ml-2 size-4" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
export default function LoginPage() {
  return (
    <React.Suspense fallback={<p>Opening secure sign-in...</p>}>
      <WorkerLoginForm />
    </React.Suspense>
  );
}
