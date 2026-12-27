import type { AppDatabase } from './types';

type LinkSource = Pick<AppDatabase, 'matches' | 'events'>;

const sameOpponent = (a?: string, b?: string) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/**
 * Uzupełnia brakującą połowę pary mecz ↔ wydarzenie: po odpowiadającym
 * identyfikatorze (`evt_X` ↔ `mat_X`) lub po nazwie rywala.
 */
export function resolveMatchEventLink(
  db: LinkSource,
  matchId?: string,
  eventId?: string
): { matchId?: string; eventId?: string; opponent?: string } {
  let match = db.matches.find((m) => m.id === matchId);
  let event = db.events.find((e) => e.id === eventId);
  let resolvedMatchId = matchId || undefined;
  let resolvedEventId = eventId || undefined;

  if (event && !resolvedMatchId) {
    const twinId = event.id.replace('evt_', 'mat_');
    match = db.matches.find((m) => m.id === twinId || sameOpponent(m.opponent, event!.opponent));
    resolvedMatchId = match?.id;
  } else if (match && !resolvedEventId) {
    const twinId = match.id.replace('mat_', 'evt_');
    event = db.events.find((e) => e.id === twinId || sameOpponent(e.opponent, match!.opponent));
    resolvedEventId = event?.id;
  }

  return {
    matchId: resolvedMatchId,
    eventId: resolvedEventId,
    opponent: resolvedMatchId ? match?.opponent : event?.opponent,
  };
}
