import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { readDatabaseAsync } from '@/lib/db';
import { signToken, setSessionCookies, authenticateSuperAdmin, getSuperAdminUser } from '@/lib/auth';
import { checkRateLimit, resetRateLimit, getClientIp } from '@/lib/rate-limit';
import { listClubsAsync, DEFAULT_CLUB_ID } from '@/lib/clubs';
import type { User } from '@/lib/types';

const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
// Porównywany, gdy konto nie istnieje — czas odpowiedzi nie zdradza, czy e-mail jest w bazie
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) {
      return NextResponse.json({ error: 'Podaj login / e-mail i hasło' }, { status: 400 });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const rateKey = `login:${getClientIp(request)}:${normalizedEmail}`;
    const rate = checkRateLimit(rateKey, MAX_ATTEMPTS, ATTEMPT_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Zbyt wiele nieudanych prób logowania. Spróbuj ponownie za ${Math.ceil(rate.retryAfterSeconds / 60)} min.` },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    if (authenticateSuperAdmin(normalizedEmail, String(password))) {
      resetRateLimit(rateKey);
      const superUser = getSuperAdminUser();
      const response = NextResponse.json({
        success: true,
        user: superUser,
        redirectTo: '/superadmin',
        message: 'Zalogowano jako Administrator Portalu (SuperAdmin)',
      });
      setSessionCookies(response, request, signToken(superUser, DEFAULT_CLUB_ID));
      return response;
    }

    const clubs = await listClubsAsync();
    let matchedUser: User | null = null;
    let matchedClubId = DEFAULT_CLUB_ID;

    for (const club of clubs) {
      if (!club.isActive && club.id !== DEFAULT_CLUB_ID) continue;
      const db = await readDatabaseAsync(club.id);
      const found = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (found) {
        matchedUser = found;
        matchedClubId = club.id;
        break;
      }
    }

    const passwordOk = bcrypt.compareSync(String(password), matchedUser?.passwordHash || DUMMY_HASH);
    if (!matchedUser || !matchedUser.passwordHash || !passwordOk) {
      return NextResponse.json({ error: 'Nieprawidłowy login / e-mail lub hasło' }, { status: 401 });
    }

    resetRateLimit(rateKey);
    const { passwordHash: _, ...safeUser } = matchedUser;
    const matchedClub = clubs.find((c) => c.id === matchedClubId);

    const response = NextResponse.json({
      success: true,
      user: { ...safeUser, clubId: matchedClubId, isSuperAdmin: false },
      club: matchedClub,
      redirectTo: '/',
      message: `Zalogowano jako ${safeUser.name} (${matchedClub?.name || 'Klub'})`,
    });
    setSessionCookies(response, request, signToken(matchedUser, matchedClubId), matchedClubId);
    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Wystąpił błąd podczas logowania' }, { status: 500 });
  }
}
