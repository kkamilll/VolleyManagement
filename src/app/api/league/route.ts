import { NextResponse } from 'next/server';
import { getEffectiveDatabaseAsync, getActiveSeasonIdFromRequest, readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getServerUser, hasPermission, getActiveClubIdFromCookies } from '@/lib/auth';
import { rejectInArchiveMode } from '@/lib/api';
import { DEFAULT_CLUB_ID, getClubByIdAsync } from '@/lib/clubs';
import { AppDatabase, User, LeagueTableTeam, LeaguePhoto, LeaguePhase } from '@/lib/types';
import { DEFAULT_LALS_PHASES, DEFAULT_LALS_SCHEDULE } from '@/lib/league-defaults';

/**
 * Fazy zapisane w bazie klubu. Klub bazowy startuje od kopii danych LALS,
 * pozostałe od pustej listy — nie mogą dostać cudzej tabeli.
 */
function ensureLeaguePhases(db: AppDatabase): LeaguePhase[] {
  if (!db.leaguePhases || db.leaguePhases.length === 0) {
    db.leaguePhases = getActiveClubIdFromCookies() === DEFAULT_CLUB_ID ? structuredClone(DEFAULT_LALS_PHASES) : [];
  }
  return db.leaguePhases;
}

/** Ustawia (lub usuwa) herb drużyny we wszystkich tabelach klubu. */
function setTeamLogo(db: AppDatabase, teamName: string, logoUrl?: string): void {
  const target = teamName.toLowerCase();
  const tables = [db.leagueTable || [], ...(db.leaguePhases || []).map((p) => p.table || [])];
  for (const team of tables.flat()) {
    if (team.teamName.toLowerCase().trim() !== target) continue;
    if (logoUrl) team.logo = logoUrl;
    else delete team.logo;
  }
}

function describeUploader(user: Pick<User, 'name' | 'role' | 'isCaptain'>): string {
  const role =
    user.role === 'KIEROWNIK' ? 'Kierownik' : user.isCaptain ? 'Kapitan' : user.role === 'TRENER' ? 'Trener' : 'Zawodnik';
  return `${user.name} (${role})`;
}

export async function GET(request: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
  }

  const seasonId = getActiveSeasonIdFromRequest(request);
  const activeClubId = getActiveClubIdFromCookies();
  const isDefaultClub = activeClubId === DEFAULT_CLUB_ID;
  const activeClub = await getClubByIdAsync(activeClubId);
  const db = await getEffectiveDatabaseAsync(seasonId);

  const leaguePhases: LeaguePhase[] = (db.leaguePhases && db.leaguePhases.length > 0)
    ? db.leaguePhases
    : isDefaultClub
    ? DEFAULT_LALS_PHASES
    : [];

  const url = new URL(request.url);
  const requestedPhaseId = url.searchParams.get('phaseId');
  const activePhaseId = requestedPhaseId || db.activeLeaguePhaseId || leaguePhases[0]?.id || 'faza_1';

  let currentPhase = leaguePhases.find(p => p.id === activePhaseId);
  if (!currentPhase) {
    currentPhase = leaguePhases[0] || (isDefaultClub ? DEFAULT_LALS_PHASES[0] : undefined);
  }

  const leagueTable = (currentPhase && currentPhase.table && currentPhase.table.length > 0)
    ? currentPhase.table
    : (db.leagueTable && db.leagueTable.length > 0)
    ? db.leagueTable
    : isDefaultClub
    ? DEFAULT_LALS_PHASES[0].table
    : [];

  const leaguePhotos = db.leaguePhotos || [];
  const leagueMatches = (db.matches || []).filter(m => m.matchType === 'Mecz ligowy');

  return NextResponse.json({
    leagueName: isDefaultClub
      ? 'Lubońska Amatorska Liga Siatkówki (LALS)'
      : (activeClub?.leagueName || 'Liga'),
    leagueLogo: isDefaultClub ? '/lals_logo.png' : (activeClub?.logoUrl || ''),
    volleyStationUrl: isDefaultClub
      ? 'https://panel.volleystation.com/website/809/pl/phase-6925-l3d-20262027/'
      : '',
    leaguePhases,
    activeLeaguePhaseId: currentPhase?.id || '',
    currentPhase: currentPhase || null,
    advancementSpots: currentPhase?.advancementSpots ?? 3,
    advancementTargetName: currentPhase?.advancementTargetName || 'Awans do Grupy Finałowej (Top 3)',
    leagueTable,
    leaguePhotos,
    leagueSchedule: (db.leagueSchedule && db.leagueSchedule.length > 0)
      ? db.leagueSchedule
      : isDefaultClub
      ? DEFAULT_LALS_SCHEDULE
      : [],
    teamCrests: db.teamCrests || {},
    matches: leagueMatches
  });
}

export async function POST(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    const canManageLeague = hasPermission(user, 'canManageMatches');
    const canManagePhotos = hasPermission(user, 'canManageEvents') || hasPermission(user, 'canManageMatches');
    const body = await request.json();
    const db = await readDatabaseAsync();

    if (body.action === 'ADD_PHOTO') {
      if (!canManagePhotos) {
        return NextResponse.json({ error: 'Brak uprawnień do dodawania zdjęć' }, { status: 403 });
      }
      const { url, title, matchName, caption, category, eventId, matchId, seriesId, seriesTitle } = body;
      if (!url || !title) {
        return NextResponse.json({ error: 'Podaj link do zdjęcia oraz tytuł' }, { status: 400 });
      }

      const newPhoto: LeaguePhoto = {
        id: `ph_${Date.now()}`,
        url: url.trim(),
        title: title.trim(),
        matchName: matchName ? matchName.trim() : undefined,
        category: category || 'MECZ',
        eventId: eventId || undefined,
        matchId: matchId || undefined,
        caption: caption ? caption.trim() : undefined,
        seriesId: seriesId || undefined,
        seriesTitle: seriesTitle ? seriesTitle.trim() : undefined,
        date: new Date().toISOString().slice(0, 10),
        uploadedBy: describeUploader(user)
      };

      if (!db.leaguePhotos) db.leaguePhotos = [];
      db.leaguePhotos.unshift(newPhoto);
      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        photo: newPhoto,
        message: 'Zdjęcie zostało dodane do galerii!'
      });
    }

    if (body.action === 'ADD_PHOTOS_BATCH') {
      if (!canManagePhotos) {
        return NextResponse.json({ error: 'Brak uprawnień do dodawania serii zdjęć' }, { status: 403 });
      }
      const { photos, seriesTitle, category, matchName, eventId, matchId, caption } = body;
      if (!Array.isArray(photos) || photos.length === 0) {
        return NextResponse.json({ error: 'Nie wybrano żadnych zdjęć' }, { status: 400 });
      }

      const seriesId = `series_${Date.now()}`;
      const effectiveSeriesTitle = seriesTitle?.trim() || matchName?.trim() || 'Seria zdjęć';
      const uploadedBy = describeUploader(user);
      const currentDate = new Date().toISOString().slice(0, 10);

      const newPhotos: LeaguePhoto[] = photos.map((item: any, idx: number) => ({
        id: `ph_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
        url: typeof item === 'string' ? item : item.url,
        title: (typeof item === 'object' && item.title) ? item.title.trim() : `${effectiveSeriesTitle} #${idx + 1}`,
        matchName: matchName ? matchName.trim() : undefined,
        category: category || (matchName ? 'MECZ' : 'INNE'),
        eventId: eventId || undefined,
        matchId: matchId || undefined,
        caption: (typeof item === 'object' && item.caption) ? item.caption.trim() : (caption ? caption.trim() : undefined),
        date: currentDate,
        uploadedBy,
        seriesId,
        seriesTitle: effectiveSeriesTitle
      }));

      if (!db.leaguePhotos) db.leaguePhotos = [];
      db.leaguePhotos = [...newPhotos, ...db.leaguePhotos];
      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        photos: newPhotos,
        message: `Pomyślnie dodano serię ${newPhotos.length} zdjęć do galerii!`
      });
    }

    if (body.action === 'DELETE_SERIES') {
      if (!canManagePhotos) {
        return NextResponse.json({ error: 'Brak uprawnień do usuwania serii zdjęć' }, { status: 403 });
      }
      const { seriesId } = body;
      if (seriesId) {
        db.leaguePhotos = (db.leaguePhotos || []).filter(p => p.seriesId !== seriesId);
        await writeDatabaseAsync(db);
        return NextResponse.json({ success: true, message: 'Cała seria zdjęć została usunięta' });
      }
    }

    if (body.action === 'DELETE_PHOTO') {
      if (!canManagePhotos) {
        return NextResponse.json({ error: 'Brak uprawnień do usuwania zdjęć' }, { status: 403 });
      }
      const { photoId } = body;
      db.leaguePhotos = (db.leaguePhotos || []).filter(p => p.id !== photoId);
      await writeDatabaseAsync(db);
      return NextResponse.json({ success: true, message: 'Zdjęcie usunięte' });
    }

    if (body.action === 'SWITCH_PHASE') {
      if (!canManageLeague) {
        return NextResponse.json({ error: 'Tylko Zarząd może przełączać fazy rozgrywek' }, { status: 403 });
      }
      const { phaseId } = body;
      if (!phaseId) {
        return NextResponse.json({ error: 'Podaj ID fazy' }, { status: 400 });
      }
      db.activeLeaguePhaseId = phaseId;
      if (db.leaguePhases) {
        db.leaguePhases.forEach(p => {
          p.isActive = (p.id === phaseId);
        });
      }
      await writeDatabaseAsync(db);
      return NextResponse.json({ success: true, activeLeaguePhaseId: phaseId, message: 'Przełączono aktywną fazę rozgrywek' });
    }

    if (body.action === 'UPDATE_PHASE') {
      if (!canManageLeague) {
        return NextResponse.json({ error: 'Tylko Zarząd klubu może edytować fazy ligowe' }, { status: 403 });
      }
      const { phase } = body;
      if (!phase || !phase.id) {
        return NextResponse.json({ error: 'Nieprawidłowe dane fazy' }, { status: 400 });
      }
      const leaguePhases = ensureLeaguePhases(db);
      const idx = leaguePhases.findIndex(p => p.id === phase.id);
      if (idx !== -1) {
        leaguePhases[idx] = { ...leaguePhases[idx], ...phase };
      } else {
        leaguePhases.push(phase);
      }
      await writeDatabaseAsync(db);
      return NextResponse.json({ success: true, phase: leaguePhases.find(p => p.id === phase.id), message: 'Faza zaktualizowana' });
    }

    if (body.action === 'CREATE_PHASE') {
      if (!canManageLeague) {
        return NextResponse.json({ error: 'Tylko Zarząd klubu może tworzyć nową fazę ligową' }, { status: 403 });
      }
      const { name, shortName, advancementSpots, advancementTargetName, teamsCount, table } = body;
      if (!name) {
        return NextResponse.json({ error: 'Podaj nazwę nowej fazy' }, { status: 400 });
      }
      const leaguePhases = ensureLeaguePhases(db);
      const newPhase: LeaguePhase = {
        id: `faza_${Date.now()}`,
        name: name.trim(),
        shortName: shortName?.trim() || `Faza ${leaguePhases.length + 1}`,
        isActive: false,
        advancementSpots: Number(advancementSpots) || 1,
        advancementTargetName: advancementTargetName?.trim() || 'Mistrzostwo ligi',
        teamsCount: Number(teamsCount) || (Array.isArray(table) ? table.length : 0),
        table: Array.isArray(table) ? table : [],
        createdAt: new Date().toISOString()
      };
      leaguePhases.push(newPhase);
      await writeDatabaseAsync(db);
      return NextResponse.json({ success: true, phase: newPhase, message: 'Nowa faza ligowa została utworzona!' });
    }

    if (body.action === 'DELETE_PHASE') {
      if (!canManageLeague) {
        return NextResponse.json({ error: 'Tylko Zarząd klubu może usuwać fazę ligową' }, { status: 403 });
      }
      const { phaseId } = body;
      if (!phaseId) return NextResponse.json({ error: 'Brak ID fazy' }, { status: 400 });

      if (db.leaguePhases && db.leaguePhases.length > 1) {
        db.leaguePhases = db.leaguePhases.filter(p => p.id !== phaseId);
        if (db.activeLeaguePhaseId === phaseId) {
          db.activeLeaguePhaseId = db.leaguePhases[0].id;
          db.leaguePhases[0].isActive = true;
        }
        await writeDatabaseAsync(db);
        return NextResponse.json({ success: true, message: 'Faza została usunięta', activeLeaguePhaseId: db.activeLeaguePhaseId });
      } else {
        return NextResponse.json({ error: 'Nie można usunąć jedynej fazy w lidze' }, { status: 400 });
      }
    }

    if (body.action === 'SPLIT_PHASE') {
      if (!canManageLeague) {
        return NextResponse.json({ error: 'Tylko Zarząd klubu może dzielić fazy ligowe' }, { status: 403 });
      }
      const { sourcePhaseId, newPhaseName, newPhaseShortName, startRank, endRank, advancementSpots, advancementTargetName, carryOverStats } = body;
      if (!sourcePhaseId || !newPhaseName) {
        return NextResponse.json({ error: 'Podaj ID fazy źródłowej oraz nazwę nowej grupy' }, { status: 400 });
      }

      const leaguePhases = ensureLeaguePhases(db);
      const sourcePhase = leaguePhases.find(p => p.id === sourcePhaseId);
      if (!sourcePhase || !sourcePhase.table) {
        return NextResponse.json({ error: 'Nie znaleziono fazy źródłowej lub jej tabeli' }, { status: 404 });
      }

      const start = Math.max(1, Number(startRank) || 1) - 1;
      const end = Math.min(sourcePhase.table.length, Number(endRank) || sourcePhase.table.length);
      const selectedTeams = sourcePhase.table.slice(start, end);

      const splitTable: LeagueTableTeam[] = selectedTeams.map((t, idx) => ({
        id: `t_${Date.now()}_${idx}`,
        position: idx + 1,
        teamName: t.teamName,
        matchesPlayed: carryOverStats ? t.matchesPlayed : 0,
        points: carryOverStats ? t.points : 0,
        setsWon: carryOverStats ? t.setsWon : 0,
        setsLost: carryOverStats ? t.setsLost : 0,
        pointsWon: carryOverStats ? t.pointsWon : 0,
        pointsLost: carryOverStats ? t.pointsLost : 0,
        form: carryOverStats ? (t.form || []) : []
      }));

      const newPhase: LeaguePhase = {
        id: `faza_${Date.now()}`,
        name: newPhaseName.trim(),
        shortName: newPhaseShortName?.trim() || `Grupa (${start + 1}-${end})`,
        isActive: false,
        advancementSpots: Number(advancementSpots) || 1,
        advancementTargetName: advancementTargetName?.trim() || 'Mistrzostwo ligi',
        teamsCount: splitTable.length,
        table: splitTable,
        createdAt: new Date().toISOString()
      };

      leaguePhases.push(newPhase);
      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        phase: newPhase,
        message: `Utworzono fazę: "${newPhase.name}" z ${splitTable.length} zespołami (miejsca ${start + 1} do ${end})!`
      });
    }

    if (body.action === 'SET_TEAM_CREST') {
      if (!canManagePhotos) {
        return NextResponse.json({ error: 'Brak uprawnień do zmiany herbów drużyn' }, { status: 403 });
      }
      const { teamName, logoUrl } = body;
      if (!teamName || !logoUrl) {
        return NextResponse.json({ error: 'Podaj nazwę drużyny i plik/adres herbu' }, { status: 400 });
      }

      const cleanName = teamName.trim();
      if (!db.teamCrests) db.teamCrests = {};
      db.teamCrests[cleanName] = logoUrl;

      setTeamLogo(db, cleanName, logoUrl);

      await writeDatabaseAsync(db);
      return NextResponse.json({
        success: true,
        message: `Herb drużyny "${cleanName}" został zapisany!`,
        teamCrests: db.teamCrests
      });
    }

    if (body.action === 'DELETE_TEAM_CREST') {
      if (!canManagePhotos) {
        return NextResponse.json({ error: 'Brak uprawnień do zmiany herbów drużyn' }, { status: 403 });
      }
      const { teamName } = body;
      if (teamName && db.teamCrests) {
        const cleanName = teamName.trim();
        delete db.teamCrests[cleanName];

        setTeamLogo(db, cleanName);

        await writeDatabaseAsync(db);
        return NextResponse.json({
          success: true,
          message: `Herb drużyny "${cleanName}" został usunięty`,
          teamCrests: db.teamCrests
        });
      }
      return NextResponse.json({ error: 'Podaj nazwę drużyny do usunięcia herbu' }, { status: 400 });
    }

    if (body.action === 'UPDATE_TABLE') {
      if (!canManageLeague) {
        return NextResponse.json({ error: 'Tylko Zarząd klubu może aktualizować oficjalną tabelę ligową' }, { status: 403 });
      }
      const { table, phaseId } = body;
      if (Array.isArray(table)) {
        const leaguePhases = ensureLeaguePhases(db);
        const targetPhaseId = phaseId || db.activeLeaguePhaseId || 'faza_1';
        const targetPhase = leaguePhases.find(p => p.id === targetPhaseId);
        if (targetPhase) {
          targetPhase.table = table;
          targetPhase.teamsCount = table.length;
        } else if (leaguePhases.length === 0) {
          leaguePhases.push({
            id: targetPhaseId,
            name: 'Faza I',
            shortName: 'Faza I',
            isActive: true,
            advancementSpots: 3,
            advancementTargetName: 'Awans do kolejnej fazy',
            teamsCount: table.length,
            table,
            createdAt: new Date().toISOString()
          });
        }
        db.leagueTable = table;
        await writeDatabaseAsync(db);
        return NextResponse.json({ success: true, message: 'Tabela ligowa zaktualizowana' });
      }
    }

    return NextResponse.json({ error: 'Nieprawidłowa akcja' }, { status: 400 });
  } catch (error) {
    console.error('League API error:', error);
    return NextResponse.json({ error: 'Błąd przetwarzania zapytania ligowego' }, { status: 500 });
  }
}

