import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { ACTIVE_CLUB_COOKIE_NAME, DEFAULT_CLUB_ID } from './club-types';
import { JWT_SECRET } from './jwt';

/**
 * Odczyt sesji z ciasteczek. Osobny moduł, bo korzystają z niego zarówno
 * auth.ts, jak i db.ts (wybór bazy klubu), a auth.ts importuje db.ts.
 */

export const AUTH_COOKIE_NAME = 'volley_auth_session';
export const SUPERADMIN_ID = 'platform_superadmin';

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
  clubId?: string;
  isSuperAdmin?: boolean;
  iat?: number;
}

const SAFE_CLUB_ID_RE = /^[a-z0-9-_]{1,64}$/i;

export function verifyToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch {
    return null;
  }
}

/** Klub bieżącej sesji. Tylko SuperAdmin może go nadpisać ciasteczkiem. */
export function getActiveClubIdFromCookies(): string {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    const payload = token ? verifyToken(token) : null;
    if (payload) {
      if (payload.userId === SUPERADMIN_ID) {
        const override = cookieStore.get(ACTIVE_CLUB_COOKIE_NAME)?.value;
        if (override && SAFE_CLUB_ID_RE.test(override)) return override;
      }
      if (payload.clubId && SAFE_CLUB_ID_RE.test(payload.clubId)) return payload.clubId;
    }
  } catch {
    // Poza kontekstem żądania (build / skrypt)
  }
  return DEFAULT_CLUB_ID;
}
