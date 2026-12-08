import { NextResponse, type NextRequest } from 'next/server';
import { isPortalTokenValid } from '@/lib/portal-session';

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get('hec_worker_token')?.value;
  const valid = isPortalTokenValid(token);
  if (pathname === '/login') {
    // A failed API session must never be redirected back by a stale cookie.
    const response = NextResponse.next();
    if (request.nextUrl.searchParams.has('error') || !valid) {
      response.cookies.delete('hec_worker_token');
    }
    return response;
  }
  const protectedPage = ['/', '/dashboard', '/applications'].some(
    (prefix) =>
      pathname === prefix ||
      (prefix !== '/' && pathname.startsWith(prefix + '/'))
  );
  if (protectedPage && !valid) {
    const login = new URL(
      '/login',
      process.env.NEXT_PUBLIC_APP_URL || request.url
    );
    login.searchParams.set('callbackUrl', pathname + search);
    login.searchParams.set('error', 'Please sign in to continue.');
    const response = NextResponse.redirect(login);
    response.cookies.delete('hec_worker_token');

    return response;
  }
  return NextResponse.next();
}
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
