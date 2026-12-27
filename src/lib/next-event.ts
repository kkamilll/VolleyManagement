import type { EventItem } from './types';

export interface LeagueFixture {
  round?: number | string;
  matchNumber?: number | string;
  homeTeam: string;
  awayTeam: string;
  date?: string;
  dateStr?: string;
  timeStr?: string;
  isFinished?: boolean;
}

export interface NextUp {
  /** Wydarzenie z terminarza — tylko do niego można zgłosić obecność */
  event?: EventItem;
  /** Mecz z terminarza ligi: ten sam co `event` albo samodzielny, gdy nie dodano go do terminarza */
  fixture?: LeagueFixture;
}

/** Wydarzenie uznajemy za bieżące jeszcze przez pół dnia po jego rozpoczęciu. */
const GRACE_MS = 12 * 3_600_000;

function sameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

export function getUpcomingEvents(events: EventItem[], now = Date.now()): EventItem[] {
  return events
    .filter((e) => Date.parse(e.date) >= now - GRACE_MS && !e.isCompleted && e.status !== 'ZAKONCZONY')
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/**
 * Najbliższe wydarzenie drużyny. Mecz z terminarza ligi łączymy z wydarzeniem tylko
 * wtedy, gdy to ten sam mecz — inaczej przyciski obecności dotyczyłyby czegoś innego,
 * niż widać na karcie.
 */
export function getNextUp(
  events: EventItem[],
  fixtures: LeagueFixture[],
  isOurTeam: (name: string) => boolean,
  now = Date.now()
): NextUp {
  const event = getUpcomingEvents(events, now)[0];
  const open = fixtures
    .filter((f) => !f.isFinished && (isOurTeam(f.homeTeam) || isOurTeam(f.awayTeam)))
    .filter((f) => !f.date || Date.parse(f.date) >= now - GRACE_MS)
    .sort((a, b) => (a.date ? Date.parse(a.date) : Infinity) - (b.date ? Date.parse(b.date) : Infinity) || 0);
  const fixture = open[0];

  if (!event) return fixture ? { fixture } : {};
  if (event.type === 'MECZ') {
    const same = open.find((f) => f.date && sameDay(f.date, event.date));
    if (same) return { event, fixture: same };
  }
  if (fixture?.date && Date.parse(fixture.date) < Date.parse(event.date)) return { fixture };
  return { event };
}
