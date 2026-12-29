import { NextResponse } from 'next/server';
import { readDatabaseAsync, withoutPasswordHashes, writeDatabaseAsync } from '@/lib/db';
import { getServerUser, hasPermission } from '@/lib/auth';
import { rejectInArchiveMode } from '@/lib/api';
import { getRolePermissions } from '@/lib/permissions';
import { Role } from '@/lib/types';

export async function GET() {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    if (user.role !== 'KIEROWNIK' && user.role !== 'TRENER' && !user.isCaptain && !hasPermission(user, 'isAdmin')) {
      return NextResponse.json({ error: 'Brak uprawnień administratora' }, { status: 403 });
    }

    const db = await readDatabaseAsync();
    const users = withoutPasswordHashes(db.users).map((u) => ({
      ...u,
      permissions: u.permissions || getRolePermissions(u.role),
    }));

    return NextResponse.json({ users });
  } catch (error) {
    console.error('Admin permissions GET error:', error);
    return NextResponse.json({ error: 'Błąd serwera' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const archived = rejectInArchiveMode(request, 'Zmiana uprawnień w zarchiwizowanym sezonie jest zablokowana.');
    if (archived) return archived;

    const currentUser = await getServerUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    if (currentUser.role !== 'KIEROWNIK' && currentUser.role !== 'TRENER' && !currentUser.isCaptain && !hasPermission(currentUser, 'isAdmin')) {
      return NextResponse.json({ error: 'Tylko Kierownik lub Trener może zarządzać uprawnieniami' }, { status: 403 });
    }

    const body = await request.json();
    const { userId, role, permissions } = body;

    if (!userId) {
      return NextResponse.json({ error: 'Brak ID użytkownika' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const targetUser = db.users.find(u => u.id === userId);
    if (!targetUser) {
      return NextResponse.json({ error: 'Użytkownik nie istnieje' }, { status: 404 });
    }

    const isSuperUser = currentUser.role === 'KIEROWNIK' || hasPermission(currentUser, 'isAdmin');

    // Trener bez uprawnień administratora nie może ruszać kont zarządu ani nadawać uprawnień samemu sobie
    if (!isSuperUser) {
      const targetIsPrivileged = targetUser.role === 'KIEROWNIK' || Boolean(targetUser.permissions?.isAdmin);
      if (targetIsPrivileged || targetUser.id === currentUser.id) {
        return NextResponse.json({ error: 'Tylko Kierownik drużyny może zmieniać uprawnienia tego konta' }, { status: 403 });
      }
    }

    if (role && ['KIEROWNIK', 'TRENER', 'ZAWODNIK'].includes(role)) {
      if (role === 'KIEROWNIK' && !isSuperUser) {
        return NextResponse.json({ error: 'Tylko Kierownik drużyny może nadawać rolę Kierownika' }, { status: 403 });
      }
      if (targetUser.id === currentUser.id && role !== targetUser.role && currentUser.role === 'KIEROWNIK') {
        const otherManagers = db.users.filter(u => u.id !== currentUser.id && u.role === 'KIEROWNIK').length;
        if (otherManagers === 0) {
          return NextResponse.json({ error: 'Nie możesz odebrać sobie roli Kierownika - w klubie nie byłoby żadnego kierownika.' }, { status: 400 });
        }
      }
    }

    if (permissions && typeof permissions === 'object') {
      const currentAdminPerm = Boolean(targetUser.permissions?.isAdmin);
      const newAdminPerm = Boolean(permissions.isAdmin);
      const currentFeePerm = Boolean(targetUser.permissions?.canManageFees);
      const newFeePerm = Boolean(permissions.canManageFees);

      if ((newAdminPerm !== currentAdminPerm || newFeePerm !== currentFeePerm) && !isSuperUser) {
        return NextResponse.json({ error: 'Tylko Kierownik drużyny może zarządzać uprawnieniami administratora i kasy' }, { status: 403 });
      }

      targetUser.permissions = {
        canManageMatches: Boolean(permissions.canManageMatches),
        canManageEvents: Boolean(permissions.canManageEvents),
        canManageStats: Boolean(permissions.canManageStats),
        canManageTactics: Boolean(permissions.canManageTactics),
        canManageFees: isSuperUser ? newFeePerm : currentFeePerm,
        canPostAnnouncements: Boolean(permissions.canPostAnnouncements),
        canCreatePolls: Boolean(permissions.canCreatePolls),
        isAdmin: isSuperUser ? newAdminPerm : currentAdminPerm
      };
    }

    // Rola dopiero po wszystkich walidacjach - obiekt pochodzi ze współdzielonego bufora bazy
    if (['KIEROWNIK', 'TRENER', 'ZAWODNIK'].includes(role)) {
      targetUser.role = role as Role;
    }

    await writeDatabaseAsync(db);

    const { passwordHash: _, ...safeUpdated } = targetUser;
    return NextResponse.json({
      success: true,
      user: safeUpdated,
      message: `Uprawnienia użytkownika ${targetUser.name} zostały pomyślnie zaktualizowane!`
    });
  } catch (error) {
    console.error('Admin permissions PUT error:', error);
    return NextResponse.json({ error: 'Błąd serwera podczas zapisu uprawnień' }, { status: 500 });
  }
}

