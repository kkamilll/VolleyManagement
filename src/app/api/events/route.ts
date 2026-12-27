import { NextResponse } from 'next/server';
import { getEffectiveDatabaseAsync, getActiveSeasonIdFromRequest, readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getServerUser } from '@/lib/auth';
import { publishAnnouncement } from '@/lib/announcements';
import { addPendingPayment } from '@/lib/members';
import { canManageEvents } from '@/lib/permissions';
import { rejectInArchiveMode } from '@/lib/api';
import { EventItem, EventType, EventStatus } from '@/lib/types';

const EVENT_TYPES: EventType[] = ['MECZ', 'SPARING', 'TURNIEJ', 'TRENING'];

export async function GET(request: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
  }

  const seasonId = getActiveSeasonIdFromRequest(request);
  const db = await getEffectiveDatabaseAsync(seasonId);
  const sortedEvents = [...db.events].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  return NextResponse.json({ events: sortedEvents });
}

export async function POST(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    const canManage = canManageEvents(user);
    if (!canManage) {
      return NextResponse.json({ error: 'Tylko Trener, Kapitan lub Kierownik może tworzyć sparingi i turnieje' }, { status: 403 });
    }

    const body = await request.json();
    const { title, type, date, endDate, location, locationUrl, opponent, opponentLogo, description, costPerPerson, tournamentMatches, status, result } = body;

    if (!title || !type || !date || !location) {
      return NextResponse.json({ error: 'Uzupełnij wymagane pola (Tytuł, typ wydarzenia, data, miejsce)' }, { status: 400 });
    }
    if (!EVENT_TYPES.includes(type)) {
      return NextResponse.json({ error: 'Nieprawidłowy typ wydarzenia' }, { status: 400 });
    }
    if (Number.isNaN(Date.parse(date))) {
      return NextResponse.json({ error: 'Nieprawidłowa data wydarzenia' }, { status: 400 });
    }

    const db = await readDatabaseAsync();

    const newEvent: EventItem = {
      id: `evt_${Date.now()}`,
      title: title.trim(),
      type: type as EventType,
      status: (status as EventStatus) || (result ? 'ZAKONCZONY' : 'ANKIETA'),
      date,
      endDate: endDate || undefined,
      location: location.trim(),
      locationUrl: locationUrl ? locationUrl.trim() : undefined,
      opponent: opponent ? opponent.trim() : undefined,
      opponentLogo: opponentLogo ? opponentLogo.trim() : undefined,
      description: description ? description.trim() : '',
      costPerPerson: costPerPerson ? Number(costPerPerson) : undefined,
      result: result || undefined,
      attendees: [],
      actualAttendees: [],
      tournamentMatches: Array.isArray(tournamentMatches) ? tournamentMatches : undefined,
      createdById: user.id,
      createdByName: user.name,
      createdAt: new Date().toISOString()
    };

    if (newEvent.costPerPerson && newEvent.costPerPerson > 0 && newEvent.type === 'TURNIEJ') {
      const feeId = `fee_auto_${Date.now()}`;
      newEvent.linkedFeeId = feeId;

      db.fees.push({
        id: feeId,
        title: `Wpisowe: ${newEvent.title}`,
        amount: newEvent.costPerPerson,
        dueDate: newEvent.date.split('T')[0],
        type: 'TURNIEJ',
        description: `Wpisowe na ${newEvent.title} (${newEvent.location})`,
        createdById: user.id,
        createdByName: user.name,
        createdAt: new Date().toISOString()
      });

      const fee = { id: feeId, amount: newEvent.costPerPerson };
      db.users.filter(u => u.role === 'ZAWODNIK').forEach(player => addPendingPayment(db, fee, player));
    }

    if (newEvent.opponent && newEvent.opponentLogo) {
      if (!db.teamCrests) db.teamCrests = {};
      db.teamCrests[newEvent.opponent.trim()] = newEvent.opponentLogo;
    }

    db.events.push(newEvent);

    const typeLabel = newEvent.type === 'MECZ' ? 'Mecz' : newEvent.type === 'SPARING' ? 'Sparing' : newEvent.type === 'TURNIEJ' ? 'Turniej' : 'Trening';
    const dateFormatted = new Date(newEvent.date).toLocaleDateString('pl-PL', { 
      weekday: 'long', 
      day: 'numeric', 
      month: 'long', 
      hour: '2-digit', 
      minute: '2-digit' 
    });

    publishAnnouncement(db, user, `ann_evt_${newEvent.id}`, {
      title: `📅 Nowe wydarzenie: ${newEvent.title}`,
      content: `${typeLabel} zaplanowany na ${dateFormatted} (${newEvent.location}). Zadeklaruj swoją obecność w ankiecie!`,
      priority: newEvent.type === 'TRENING' ? 'NORMALNY' : 'WAZNY',
      category: newEvent.type === 'TRENING' ? 'TRENING' : 'MECZ',
      isPinned: false,
      link: `/events?eventId=${newEvent.id}`
    });

    await writeDatabaseAsync(db);

    return NextResponse.json({
      success: true,
      event: newEvent,
      message: `${newEvent.type === 'SPARING' ? 'Sparing' : newEvent.type === 'TURNIEJ' ? 'Turniej' : 'Wydarzenie'} został zorganizowany!`
    });
  } catch (error) {
    console.error('Create event error:', error);
    return NextResponse.json({ error: 'Wystąpił błąd podczas tworzenia wydarzenia' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    const canManage = canManageEvents(user);
    if (!canManage) {
      return NextResponse.json({ error: 'Tylko Trener, Kapitan lub Kierownik może edytować sparingi i turnieje' }, { status: 403 });
    }

    const body = await request.json();
    const { id, title, type, date, endDate, location, locationUrl, opponent, opponentLogo, description, status, costPerPerson, actualAttendees, result, tournamentMatches, lineup, liveScore, bestAction, socialDraft, coachPostMatchNote } = body;

    if (!id) {
      return NextResponse.json({ error: 'Brak ID wydarzenia' }, { status: 400 });
    }
    if (type !== undefined && !EVENT_TYPES.includes(type)) {
      return NextResponse.json({ error: 'Nieprawidłowy typ wydarzenia' }, { status: 400 });
    }
    if (date !== undefined && Number.isNaN(Date.parse(date))) {
      return NextResponse.json({ error: 'Nieprawidłowa data wydarzenia' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const event = db.events.find(e => e.id === id);
    if (!event) {
      return NextResponse.json({ error: 'Wydarzenie nie istnieje' }, { status: 404 });
    }

    if (title !== undefined) event.title = title.trim();
    if (type !== undefined) event.type = type;
    if (date !== undefined) event.date = date;
    if (endDate !== undefined) event.endDate = endDate;
    if (location !== undefined) event.location = location.trim();
    if (description !== undefined) event.description = String(description).trim();
    if (locationUrl !== undefined) event.locationUrl = locationUrl ? locationUrl.trim() : undefined;
    if (opponent !== undefined) event.opponent = opponent.trim();
    if (opponentLogo !== undefined) {
      event.opponentLogo = opponentLogo ? opponentLogo.trim() : undefined;
      if (event.opponent && event.opponentLogo) {
        if (!db.teamCrests) db.teamCrests = {};
        db.teamCrests[event.opponent.trim()] = event.opponentLogo;
      }
    }
    if (costPerPerson !== undefined) event.costPerPerson = costPerPerson;
    if (status !== undefined) event.status = status as EventStatus;
    if (actualAttendees !== undefined) event.actualAttendees = actualAttendees;
    if (result !== undefined) {
      event.result = result;
      if (result && (!event.status || event.status !== 'ZAKONCZONY')) {
        event.status = 'ZAKONCZONY';
        
        const won = (result.teamSetsWon || 0) > (result.opponentSetsWon || 0);
        publishAnnouncement(db, user, `ann_res_${event.id}`, {
          title: `${won ? '🏆 Wygrana!' : '🏐 Wynik:'} ${event.title} (${result.teamSetsWon}:${result.opponentSetsWon})`,
          content: `Zakończył się ${event.type.toLowerCase()}: ${event.title}. Końcowy wynik: ${result.teamSetsWon}:${result.opponentSetsWon}. Sprawdź szczegóły w terminarzu!`,
          priority: won ? 'WAZNY' : 'NORMALNY',
          category: 'MECZ',
          link: `/events?eventId=${event.id}`
        });
      }
    }
    if (tournamentMatches !== undefined) event.tournamentMatches = tournamentMatches;
    if (lineup !== undefined) {
      const hadNoLineup = !event.lineup;
      event.lineup = lineup;
      if (hadNoLineup && lineup) {
        publishAnnouncement(db, user, `ann_lin_${event.id}`, {
          title: `📋 Skład wyjściowy: ${event.title}`,
          content: `Trener opublikował wyjściową szóstkę i założenia taktyczne na wydarzenie: ${event.title}.`,
          priority: 'WAZNY',
          category: 'MECZ',
          link: `/events?eventId=${event.id}`
        });
      }
    }
    if (liveScore !== undefined) event.liveScore = liveScore;
    if (bestAction !== undefined) event.bestAction = bestAction;
    if (socialDraft !== undefined) event.socialDraft = socialDraft;
    if (coachPostMatchNote !== undefined) event.coachPostMatchNote = coachPostMatchNote.trim();

    await writeDatabaseAsync(db);

    return NextResponse.json({
      success: true,
      event,
      message: 'Wydarzenie zostało pomyślnie zaktualizowane!'
    });
  } catch (error) {
    console.error('Update event error:', error);
    return NextResponse.json({ error: 'Błąd podczas aktualizacji wydarzenia' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    const canManage = canManageEvents(user);
    if (!canManage) {
      return NextResponse.json({ error: 'Brak uprawnień do usuwania' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Brak ID wydarzenia' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const eventToDelete = db.events.find(e => e.id === id);
    if (eventToDelete?.linkedFeeId) {
      db.fees = db.fees.filter(f => f.id !== eventToDelete.linkedFeeId);
      db.payments = db.payments.filter(p => p.feeId !== eventToDelete.linkedFeeId);
    }
    if (db.announcements) {
      db.announcements = db.announcements.filter(a => a.link !== `/events?eventId=${id}`);
    }
    db.events = db.events.filter(e => e.id !== id);
    await writeDatabaseAsync(db);

    return NextResponse.json({ success: true, message: 'Wydarzenie zostało pomyślnie usunięte' });
  } catch (error) {
    return NextResponse.json({ error: 'Błąd podczas usuwania wydarzenia' }, { status: 500 });
  }
}

