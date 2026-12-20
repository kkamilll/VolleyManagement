import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { signToken, setSessionCookies } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { User, Role, PlayerPosition } from '@/lib/types';
import {
  getClubByInviteCodeAsync,
  listClubsAsync,
} from '@/lib/clubs';

const ALLOWED_ROLES: string[] = ['KIEROWNIK', 'TRENER', 'ZAWODNIK'];
const SELF_POSITIONS: string[] = ['Przyjmujący', 'Atakujący', 'Rozgrywający', 'Środkowy', 'Libero', 'Sztab trenerski', 'Zarząd'];

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, email, password, role, number, position, height, phone, inviteCode } = body;

    if (!name || !email || !password) {
      return NextResponse.json({ error: 'Uzupełnij wymagane pola (Imię i nazwisko, e-mail, hasło)' }, { status: 400 });
    }

    const rate = checkRateLimit(`register:${getClientIp(request)}`, 10, 60 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Zbyt wiele prób rejestracji z tego adresu. Spróbuj ponownie później.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return NextResponse.json({ error: 'Nieprawidłowe dane formularza' }, { status: 400 });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: 'Podaj poprawny adres e-mail' }, { status: 400 });
    }

    if (name.trim().length < 2 || name.trim().length > 100) {
      return NextResponse.json({ error: 'Imię i nazwisko musi mieć od 2 do 100 znaków' }, { status: 400 });
    }

    if (password.length < 6 || password.length > 128) {
      return NextResponse.json({ error: 'Hasło musi mieć od 6 do 128 znaków' }, { status: 400 });
    }

    if (!inviteCode || !String(inviteCode).trim()) {
      return NextResponse.json(
        { error: 'Podaj kod zaproszenia klubu otrzymany od trenera lub kierownika.' },
        { status: 400 }
      );
    }

    const targetClub = await getClubByInviteCodeAsync(String(inviteCode).trim());
    if (!targetClub || !targetClub.isActive) {
      return NextResponse.json(
        { error: 'Nieprawidłowy lub nieaktywny kod zaproszenia klubu. Poproś trenera lub kierownika o aktualny kod.' },
        { status: 400 }
      );
    }

    const normalizedEmail = email.trim().toLowerCase();

    const allClubs = await listClubsAsync();
    for (const c of allClubs) {
      const cDb = await readDatabaseAsync(c.id);
      if (cDb.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        return NextResponse.json({ error: 'Użytkownik o takim adresie e-mail już istnieje w portalu' }, { status: 400 });
      }
    }

    const db = await readDatabaseAsync(targetClub.id);

    const hasUsers = Boolean(db.users && db.users.length > 0);
    const assignedRole: Role = hasUsers ? 'ZAWODNIK' : (ALLOWED_ROLES.includes(role) ? (role as Role) : 'KIEROWNIK');

    const passwordHash = bcrypt.hashSync(password, 10);
    const newUser: User = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      email: normalizedEmail,
      role: assignedRole,
      number: number ? parseInt(number, 10) : undefined,
      position: SELF_POSITIONS.includes(position) ? (position as PlayerPosition) : (assignedRole === 'ZAWODNIK' ? 'Przyjmujący' : 'Zarząd'),
      height: height ? parseInt(height, 10) : undefined,
      phone: phone ? String(phone).trim().slice(0, 30) : undefined,
      status: 'Aktywny',
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);

    if (newUser.role === 'ZAWODNIK') {
      db.fees.forEach((fee) => {
        db.payments.push({
          id: `pay_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          feeId: fee.id,
          userId: newUser.id,
          userName: newUser.name,
          amount: fee.amount,
          status: 'OCZEKUJE',
        });
      });
    }

    await writeDatabaseAsync(db, targetClub.id);

    const token = signToken(newUser, targetClub.id);
    const { passwordHash: _, ...safeUser } = newUser;

    const response = NextResponse.json({
      success: true,
      user: { ...safeUser, clubId: targetClub.id },
      club: targetClub,
      message: `Konto zostało pomyślnie utworzone w klubie ${targetClub.name}!`,
    });

    setSessionCookies(response, request, token, targetClub.id);

    return response;
  } catch (error) {
    console.error('Register error:', error);
    return NextResponse.json({ error: 'Wystąpił błąd podczas rejestracji' }, { status: 500 });
  }
}

