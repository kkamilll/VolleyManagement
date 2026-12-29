import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import {
  readDatabaseAsync,
  writeDatabaseAsync,
  getEffectiveDatabaseAsync,
  getActiveSeasonIdFromRequest,
} from '@/lib/db';
import { getServerUser, isPlatformSuperAdmin } from '@/lib/auth';
import { rejectInArchiveMode } from '@/lib/api';
import { addMember, createUserId, isEmailTaken, PLAYER_POSITIONS, resolvePosition } from '@/lib/members';
import { User, Role, PlayerPosition } from '@/lib/types';

export async function GET(request: Request) {
  const currentUser = await getServerUser();
  if (!currentUser) {
    return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
  }

  const seasonId = getActiveSeasonIdFromRequest(request);
  const db = await getEffectiveDatabaseAsync(seasonId);
  const now = new Date();
  const playedLeagueEvents = (db.events || []).filter(
    e => e.type === 'MECZ' && (Boolean(e.result) || e.status === 'ZAKONCZONY' || new Date(e.date) <= now)
  );
  const playedSparringEvents = (db.events || []).filter(
    e => e.type === 'SPARING' && (Boolean(e.result) || e.status === 'ZAKONCZONY')
  );

  const safeUsers = db.users.map(({ passwordHash: _, ...u }) => {
    const attendedLeague = playedLeagueEvents.filter(e =>
      (e.actualAttendees && e.actualAttendees.includes(u.id)) ||
      (e.attendees || []).some(a => a.userId === u.id && a.status === 'BEDE')
    ).length;
    const attendedSparrings = playedSparringEvents.filter(e =>
      (e.actualAttendees && e.actualAttendees.includes(u.id)) ||
      (e.attendees || []).some(a => a.userId === u.id && a.status === 'BEDE')
    ).length;

    const currentMatches = u.stats?.matchesPlayed || 0;
    const currentSparrings = u.stats?.sparringsPlayed || 0;

    if (attendedLeague > currentMatches || attendedSparrings > currentSparrings) {
      return {
        ...u,
        stats: {
          totalPoints: u.stats?.totalPoints || 0,
          attackPoints: u.stats?.attackPoints || 0,
          blockPoints: u.stats?.blockPoints || 0,
          acePoints: u.stats?.acePoints || 0,
          ...(u.stats || {}),
          matchesPlayed: Math.max(currentMatches, attendedLeague),
          sparringsPlayed: Math.max(currentSparrings, attendedSparrings),
        }
      };
    }
    return u;
  });

  return NextResponse.json({ users: safeUsers });
}

export async function POST(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const currentUser = await getServerUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
    }

    const isSuper = isPlatformSuperAdmin(currentUser);
    const isManager = isSuper || currentUser.role === 'KIEROWNIK' || Boolean(currentUser.permissions?.isAdmin);
    const isStaff = isManager || currentUser.role === 'TRENER' || Boolean(currentUser.isCaptain);
    if (!isStaff) {
      return NextResponse.json({ error: 'Tylko Kierownik, Trener lub Kapitan może dodawać członków drużyny.' }, { status: 403 });
    }

    const body = await request.json();
    const { name, email, password, role, number, position, height, phone, isCaptain } = body;

    if (!name?.trim() || !email?.trim() || !password) {
      return NextResponse.json({ error: 'Podaj imię i nazwisko, e-mail oraz hasło startowe.' }, { status: 400 });
    }
    if (String(password).length < 6) {
      return NextResponse.json({ error: 'Hasło musi mieć co najmniej 6 znaków.' }, { status: 400 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    if (await isEmailTaken(normalizedEmail)) {
      return NextResponse.json({ error: 'Użytkownik o takim adresie e-mail już istnieje w portalu.' }, { status: 400 });
    }

    const requestedRole: Role = role === 'KIEROWNIK' || role === 'TRENER' ? role : 'ZAWODNIK';
    const assignedRole: Role = isManager ? requestedRole : 'ZAWODNIK';

    const db = await readDatabaseAsync();
    const passwordHash = bcrypt.hashSync(String(password), 10);

    const newUser: User = {
      id: createUserId(),
      name: String(name).trim(),
      email: normalizedEmail,
      role: assignedRole,
      isCaptain: isManager ? Boolean(isCaptain) : false,
      number: number !== undefined && number !== '' ? Number(number) : undefined,
      position: resolvePosition(position, assignedRole),
      height: height !== undefined && height !== '' ? Number(height) : undefined,
      phone: phone ? String(phone).trim() : '',
      status: 'Aktywny',
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    addMember(db, newUser);
    await writeDatabaseAsync(db);

    const { passwordHash: _, ...safeUser } = newUser;
    return NextResponse.json({
      success: true,
      user: safeUser,
      message: `Dodano członka drużyny: ${newUser.name}`,
    });
  } catch (error) {
    console.error('POST /api/users error:', error);
    return NextResponse.json({ error: 'Błąd podczas dodawania członka drużyny.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const currentUser = await getServerUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
    }

    const body = await request.json();
    const { id, name, role, number, position, height, phone, status, stats, isCaptain, avatar, newPassword } = body;

    const isSuper = isPlatformSuperAdmin(currentUser);
    const isManager = isSuper || currentUser.role === 'KIEROWNIK' || Boolean(currentUser.permissions?.isAdmin);
    const isStaff = isManager || currentUser.role === 'TRENER' || Boolean(currentUser.isCaptain);
    if (id !== currentUser.id && !isStaff) {
      return NextResponse.json({ error: 'Brak uprawnień do edycji tego profilu' }, { status: 403 });
    }

    if (newPassword !== undefined && String(newPassword).trim() !== '') {
      if (!isManager) {
        return NextResponse.json({ error: 'Tylko Kierownik klubu może resetować hasła użytkowników.' }, { status: 403 });
      }
      if (String(newPassword).length < 6) {
        return NextResponse.json({ error: 'Nowe hasło musi mieć co najmniej 6 znaków.' }, { status: 400 });
      }
    }

    const db = await readDatabaseAsync();
    const userIndex = db.users.findIndex(u => u.id === id);
    if (userIndex === -1) {
      return NextResponse.json({ error: 'Użytkownik nie istnieje' }, { status: 404 });
    }

    const targetUser = db.users[userIndex];
    // Trener/kapitan bez uprawnień administratora nie edytuje kont kierownictwa
    const targetIsPrivileged = targetUser.role === 'KIEROWNIK' || Boolean(targetUser.permissions?.isAdmin);
    if (id !== currentUser.id && targetIsPrivileged && !isManager) {
      return NextResponse.json({ error: 'Tylko Kierownik może edytować profil członka zarządu' }, { status: 403 });
    }
    // Najpierw wszystkie walidacje, potem zmiany - targetUser pochodzi ze współdzielonego bufora bazy
    const trimmedName = name !== undefined ? String(name).trim() : undefined;
    if (trimmedName !== undefined && (trimmedName.length < 2 || trimmedName.length > 100)) {
      return NextResponse.json({ error: 'Imię i nazwisko musi mieć od 2 do 100 znaków' }, { status: 400 });
    }
    if (position && !PLAYER_POSITIONS.includes(position)) {
      return NextResponse.json({ error: 'Nieprawidłowa pozycja' }, { status: 400 });
    }
    const newRole = role && (currentUser.role === 'KIEROWNIK' || isSuper) ? (role as Role) : undefined;
    if (newRole) {
      if (!['KIEROWNIK', 'TRENER', 'ZAWODNIK'].includes(newRole)) {
        return NextResponse.json({ error: 'Nieprawidłowa rola użytkownika' }, { status: 400 });
      }
      const losesLastManager =
        targetUser.role === 'KIEROWNIK' &&
        newRole !== 'KIEROWNIK' &&
        !db.users.some((u) => u.id !== targetUser.id && u.role === 'KIEROWNIK');
      if (losesLastManager) {
        return NextResponse.json({ error: 'W klubie musi pozostać co najmniej jeden Kierownik.' }, { status: 400 });
      }
      targetUser.role = newRole;
    }
    if (trimmedName !== undefined) targetUser.name = trimmedName;

    const canAssignCaptain =
      currentUser.role === 'KIEROWNIK' ||
      isSuper ||
      (currentUser.role === 'TRENER' && id !== currentUser.id);
    if (isCaptain !== undefined && canAssignCaptain) {
      targetUser.isCaptain = Boolean(isCaptain);
    }
    if (number !== undefined) targetUser.number = number ? Number(number) : undefined;
    if (position) targetUser.position = position as PlayerPosition;
    if (height !== undefined) targetUser.height = height ? Number(height) : undefined;
    if (phone !== undefined) targetUser.phone = String(phone).trim().slice(0, 30);
    if (status && isStaff) targetUser.status = status;
    if (avatar !== undefined) {
      targetUser.avatar = avatar ? String(avatar).trim() : undefined;
    }
    if (stats !== undefined && isStaff) {
      targetUser.stats = {
        ...(targetUser.stats || {}),
        ...stats
      };
    }
    if (newPassword !== undefined && String(newPassword).trim() !== '' && isManager) {
      targetUser.passwordHash = bcrypt.hashSync(String(newPassword), 10);
      targetUser.passwordChangedAt = new Date().toISOString();
    }

    await writeDatabaseAsync(db);

    const { passwordHash: _, ...safeUser } = targetUser;
    return NextResponse.json({
      success: true,
      user: safeUser,
      message: 'Profil został pomyślnie zaktualizowany'
    });
  } catch (error) {
    console.error('PUT /api/users error:', error);
    return NextResponse.json({ error: 'Błąd podczas aktualizacji profilu' }, { status: 500 });
  }
}

