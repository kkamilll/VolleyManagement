import { NextRequest, NextResponse } from 'next/server';
import { readDatabaseAsync, writeDatabaseAsync, withoutPasswordHashes } from '@/lib/db';
import { getActiveClubIdFromCookies, getServerUser, isClubAdmin, SUPERADMIN_ID } from '@/lib/auth';
import { getEmptyClubDatabase } from '@/lib/clubs';
import { isEmailTaken } from '@/lib/members';
import { AppDatabase } from '@/lib/types';

/**
 * Sprawdza plik kopii przed zapisem. Uszkodzone konto (np. bez e-maila) psułoby
 * logowanie w całym portalu, bo szuka ono adresu we wszystkich klubach.
 */
async function findBackupError(payload: Record<string, unknown>, clubId: string): Promise<string | null> {
  if (!Array.isArray(payload.users)) {
    return 'Plik nie zawiera poprawnej struktury bazy (brak listy użytkowników)';
  }
  const damaged = Object.keys(getEmptyClubDatabase()).find((key) => payload[key] != null && !Array.isArray(payload[key]));
  if (damaged) return `Plik kopii jest uszkodzony (pole "${damaged}")`;

  for (const u of payload.users) {
    const complete = [u?.id, u?.email, u?.name].every((v) => typeof v === 'string' && v.trim());
    if (!complete || !['KIEROWNIK', 'TRENER', 'ZAWODNIK'].includes(u.role) || u.id === SUPERADMIN_ID) {
      return 'Plik kopii zawiera nieprawidłowe konto użytkownika';
    }
    if (await isEmailTaken(u.email, { exceptClubId: clubId })) {
      return `Adres ${u.email} należy już do konta w innym klubie`;
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!isClubAdmin(user)) {
      return NextResponse.json({ error: 'Brak uprawnień administratora' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const download = searchParams.get('download');
    const db = await readDatabaseAsync();

    if (download === 'true') {
      const jsonStr = JSON.stringify({ ...db, users: withoutPasswordHashes(db.users || []) }, null, 2);
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `baza_backup_${dateStr}.json`;

      return new NextResponse(jsonStr, {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="${filename}"`
        }
      });
    }

    const currentSize = Buffer.byteLength(JSON.stringify(db), 'utf-8');

    return NextResponse.json({
      success: true,
      currentSize,
      teamsCount: db.users?.length || 0,
      matchesCount: db.matches?.length || 0,
      backups: []
    });
  } catch (error) {
    console.error('Backup GET error:', error);
    return NextResponse.json({ error: 'Błąd pobierania kopii zapasowych' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!isClubAdmin(user)) {
      return NextResponse.json({ error: 'Brak uprawnień administratora' }, { status: 403 });
    }

    const body = await req.json();
    const { action, databasePayload } = body;

    if (action === 'UPLOAD_RESTORE') {
      if (!databasePayload || typeof databasePayload !== 'object') {
        return NextResponse.json({ error: 'Nieprawidłowy format danych kopii JSON' }, { status: 400 });
      }

      const invalid = await findBackupError(databasePayload, getActiveClubIdFromCookies());
      if (invalid) {
        return NextResponse.json({ error: invalid }, { status: 400 });
      }

      const current = await readDatabaseAsync();
      const hashById = new Map(current.users.map((u) => [u.id, u.passwordHash]));
      const restored = databasePayload as AppDatabase;
      restored.users = withoutPasswordHashes(restored.users).map((u) => ({ ...u, passwordHash: hashById.get(u.id) }));
      await writeDatabaseAsync(restored);

      return NextResponse.json({
        success: true,
        message: 'Baza danych została przywrócona z pliku.'
      });
    }

    return NextResponse.json({ error: 'Nieznana akcja backupu' }, { status: 400 });
  } catch (error) {
    console.error('Backup POST error:', error);
    return NextResponse.json({ error: 'Błąd operacji na kopiach zapasowych' }, { status: 500 });
  }
}

