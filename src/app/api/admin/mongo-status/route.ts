import { NextResponse } from 'next/server';
import { getServerUser, hasPermission } from '@/lib/auth';
import { getMongoDb, isMongoConfigured } from '@/lib/mongodb';

export async function GET() {
  const user = await getServerUser();
  if (!hasPermission(user, 'isAdmin')) {
    return NextResponse.json({ error: 'Brak uprawnień administratora' }, { status: 403 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json({ configured: false, connected: false, mode: 'Lokalne pliki JSON (data/)' });
  }

  try {
    const mongoDb = await getMongoDb();
    if (!mongoDb) {
      return NextResponse.json({
        configured: true,
        connected: false,
        error: 'Nie udało się połączyć z bazą MongoDB Atlas.',
      });
    }
    return NextResponse.json({ configured: true, connected: true, databaseName: mongoDb.databaseName });
  } catch (err) {
    console.error('Mongo status error:', err);
    return NextResponse.json({ configured: true, connected: false, error: 'Błąd połączenia z MongoDB Atlas.' });
  }
}
