import { NextResponse } from 'next/server';
import { getServerUser, isClubAdmin } from '@/lib/auth';
import { archiveSeason, getSeasonArchives } from '@/lib/db';

export async function GET() {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
    }

    const archives = await getSeasonArchives();
    const summaries = archives.map(a => ({
      id: a.id,
      name: a.name,
      archivedAt: a.archivedAt,
      archivedById: a.archivedById,
      archivedByName: a.archivedByName,
      summary: a.summary
    }));
    return NextResponse.json({ seasons: summaries });
  } catch (e) {
    console.error('Seasons API error:', e);
    return NextResponse.json({ error: 'Błąd serwera' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
    }

    // Archiwizacja czyści mecze, wydarzenia i składki — tak samo jak przywracanie/usuwanie sezonu wymaga uprawnień administratora klubu
    if (!isClubAdmin(user)) {
      return NextResponse.json({ error: 'Brak uprawnień. Tylko Kierownik Klubu (lub administrator) może zakończyć i zarchiwizować sezon.' }, { status: 403 });
    }

    const body = await request.json();
    const { seasonName } = body;

    if (!seasonName || typeof seasonName !== 'string' || seasonName.trim().length < 3) {
      return NextResponse.json({ error: 'Podaj poprawną nazwę sezonu (min. 3 znaki)' }, { status: 400 });
    }

    const archivedRecord = await archiveSeason(seasonName.trim(), {
      id: user.id,
      name: user.name
    });

    return NextResponse.json({ 
      success: true, 
      season: archivedRecord,
      message: `Sezon "${archivedRecord.name}" został pomyślnie zarchiwizowany. Rozpoczęto nowy sezon.`
    });
  } catch (e) {
    console.error('Seasons API error:', e);
    return NextResponse.json({ error: 'Błąd serwera' }, { status: 500 });
  }
}

