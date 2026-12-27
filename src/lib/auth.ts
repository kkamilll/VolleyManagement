import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { User } from './types';
import { readDatabaseAsync } from './db';
import { ACTIVE_CLUB_COOKIE_NAME, DEFAULT_CLUB_ID, getClubByIdAsync } from './clubs';
import { createOwnTeamMatcher, type OwnTeamMatcher } from './own-team';
import { JWT_SECRET } from './jwt';
import { AUTH_COOKIE_NAME, SUPERADMIN_ID, getActiveClubIdFromCookies, verifyToken, type TokenPayload } from './session';

export { AUTH_COOKIE_NAME, SUPERADMIN_ID, getActiveClubIdFromCookies, verifyToken };

const IS_PROD = process.env.NODE_ENV === 'production';

export const SUPERADMIN_EMAIL = (process.env.SUPERADMIN_EMAIL || 'admin@volleyhub.pl').toLowerCase().trim();
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD || (IS_PROD ? '' : 'admin123');

export function getSuperAdminUser(): User & { clubId?: string; isSuperAdmin: true } {
  return {
    id: SUPERADMIN_ID,
    name: 'Administrator Portalu',
    email: SUPERADMIN_EMAIL,
    role: 'KIEROWNIK',
    status: 'Aktywny',
    createdAt: '2026-01-01T00:00:00.000Z',
    isSuperAdmin: true,
    permissions: {
      isAdmin: true,
      canManageMatches: true,
      canManageEvents: true,
      canManageFees: true,
      canManageTactics: true,
      canManageStats: true,
      canPostAnnouncements: true,
      canCreatePolls: true,
    },
  };
}

export function authenticateSuperAdmin(identifier: string, password: string): boolean {
  if (!SUPERADMIN_PASSWORD) {
    return false;
  }
  const norm = identifier.toLowerCase().trim();
  const isLoginMatch = norm === 'admin' || norm === SUPERADMIN_EMAIL;
  if (!isLoginMatch) return false;
  const a = Buffer.from(password, 'utf8');
  const b = Buffer.from(SUPERADMIN_PASSWORD, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * SuperAdmina rozpoznajemy wyłącznie po stałym identyfikatorze konta. Adres
 * e-mail ani flaga z bazy klubu nie wystarczą — oba może ustawić użytkownik.
 */
export function isPlatformSuperAdmin(user: { id?: string } | null | undefined): boolean {
  return user?.id === SUPERADMIN_ID;
}

export { hasPermission, isClubAdmin } from './permissions';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export function isHttpsRequest(request: Request): boolean {
  return request.headers.get('x-forwarded-proto') === 'https' || request.url.startsWith('https://');
}

export function setSessionCookies(
  response: NextResponse,
  request: Request,
  token: string,
  activeClubId?: string
): void {
  const secure = isHttpsRequest(request);
  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  if (activeClubId) {
    response.cookies.set({
      name: ACTIVE_CLUB_COOKIE_NAME,
      value: activeClubId,
      httpOnly: false,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  } else {
    response.cookies.delete(ACTIVE_CLUB_COOKIE_NAME);
  }
}

/** Token wystawiony przed ostatnią zmianą hasła jest unieważniony. */
function isTokenRevoked(payload: TokenPayload, user: User): boolean {
  if (!user.passwordChangedAt || !payload.iat) return false;
  return payload.iat * 1000 < Date.parse(user.passwordChangedAt) - 1000;
}

export function signToken(user: User, clubId: string = DEFAULT_CLUB_ID): string {
  const superAdmin = isPlatformSuperAdmin(user);
  const payload: TokenPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    clubId,
    isSuperAdmin: superAdmin,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export async function getServerUser(): Promise<(User & { clubId?: string; isSuperAdmin?: boolean }) | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    if (!token) return null;

    const payload = verifyToken(token);
    if (!payload) return null;

    if (payload.userId === SUPERADMIN_ID) {
      return getSuperAdminUser();
    }

    const homeClubId = payload.clubId || DEFAULT_CLUB_ID;

    // Zawieszony lub usunięty klub: istniejące sesje jego członków tracą dostęp natychmiast
    const homeClub = await getClubByIdAsync(homeClubId);
    if (!homeClub || (!homeClub.isActive && homeClubId !== DEFAULT_CLUB_ID)) {
      return null;
    }

    const db = await readDatabaseAsync(homeClubId);
    const user = db.users.find(u => u.id === payload.userId);
    if (!user || isTokenRevoked(payload, user)) return null;

    const { passwordHash: _, ...safeUser } = user;
    return {
      ...(safeUser as User),
      clubId: homeClubId,
      isSuperAdmin: false,
    };
  } catch {
    return null;
  }
}

/** Matcher "naszej drużyny" dla klubu z bieżącej sesji (użycie w API). */
export async function getOwnTeamMatcherForRequest(): Promise<OwnTeamMatcher> {
  const club = await getClubByIdAsync(getActiveClubIdFromCookies());
  return createOwnTeamMatcher(club ? { name: club.name, shortName: club.shortName, logoUrl: club.logoUrl } : null);
}
