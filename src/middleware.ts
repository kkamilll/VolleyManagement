import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const AUTH_COOKIE_NAME = 'volley_auth_session';
const MAX_API_BODY_BYTES = 25 * 1024 * 1024;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const PUBLIC_FILE_RE = /\.(jpe?g|png|gif|svg|ico|webp|json|webmanifest)$/i;
const PUBLIC_PAGES = ['/portal', '/login', '/register'];
const PUBLIC_API_ROUTES = ['/api/clubs', '/api/clubs/current'];

function isCrossOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith('/api');

  if (pathname.startsWith('/_next') || pathname.startsWith('/static') || (!isApi && PUBLIC_FILE_RE.test(pathname))) {
    return NextResponse.next();
  }

  if (isApi) {
    if (MUTATING_METHODS.has(request.method)) {
      if (isCrossOrigin(request)) {
        return NextResponse.json({ error: 'Niedozwolone źródło żądania.' }, { status: 403 });
      }
      const contentLength = Number(request.headers.get('content-length') || 0);
      if (contentLength > MAX_API_BODY_BYTES) {
        return NextResponse.json({ error: 'Przesyłane dane są zbyt duże (maks. 25 MB).' }, { status: 413 });
      }
    }

    if (pathname.startsWith('/api/auth') || PUBLIC_API_ROUTES.includes(pathname)) {
      return NextResponse.next();
    }
    if (!request.cookies.has(AUTH_COOKIE_NAME)) {
      return NextResponse.json(
        { error: 'Brak autoryzacji. Zaloguj się, aby uzyskać dostęp do systemu.' },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  const hasSession = request.cookies.has(AUTH_COOKIE_NAME);

  // Samo ciasteczko nie znaczy, że sesja jest ważna (np. po resecie hasła), więc
  // /login musi pozostać dostępne. Zalogowanych przekierowuje AuthGuard.
  if (PUBLIC_PAGES.some((page) => pathname.startsWith(page))) {
    return NextResponse.next();
  }

  if (!hasSession) {
    return NextResponse.redirect(new URL('/portal', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
