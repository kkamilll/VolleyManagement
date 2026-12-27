import type { MatchResult, User, VolleyStationScheduleMatch } from './types';
import { normalizeForMatch } from './own-team';

/** Wynik z tabeli zawodników VolleyStation potrzebny do dopasowania do kadry. */
interface RankedPlayer {
  name: string;
  number?: number;
}

const surname = (name: string) => normalizeForMatch(name).split(' ').pop() || '';

/**
 * Dopasowuje konto z kadry do wiersza rankingu: pełne nazwisko, potem numer,
 * a na końcu samo nazwisko (np. „Maciej”/„Maciek”), ale tylko gdy jest jednoznaczne.
 */
export function findRankingForUser<T extends RankedPlayer>(
  user: Pick<User, 'name' | 'number'>,
  rankings: T[]
): T | undefined {
  const name = normalizeForMatch(user.name);
  const byName = rankings.find((r) => normalizeForMatch(r.name) === name);
  if (byName) return byName;

  const byNumber = user.number ? rankings.find((r) => r.number === user.number) : undefined;
  if (byNumber) return byNumber;

  const sameSurname = rankings.filter((r) => surname(r.name) === surname(user.name));
  return sameSurname.length === 1 ? sameSurname[0] : undefined;
}

const sameName = (a: string, b: string) => {
  const x = normalizeForMatch(a);
  const y = normalizeForMatch(b);
  return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x));
};

/**
 * Szuka zapisanego meczu odpowiadającego pozycji z importowanego terminarza.
 * Numer meczu rozstrzyga; bez niego rywal musi się zgadzać razem z dniem, żeby
 * rewanż nie nadpisał pierwszego spotkania.
 */
export function findScheduledMatch(
  matches: MatchResult[],
  fixture: { matchNumber?: number; opponent: string; date?: string }
): MatchResult | undefined {
  if (fixture.matchNumber) {
    const numberRe = new RegExp(`\\bNr\\s*${fixture.matchNumber}\\b`, 'i');
    const byNumber = matches.find(
      (m) =>
        m.matchNumber === fixture.matchNumber ||
        m.id === `mat_lals_${fixture.matchNumber}` ||
        numberRe.test(m.notes || '')
    );
    if (byNumber) return byNumber;
  }
  return matches.find(
    (m) =>
      sameName(m.opponent, fixture.opponent) &&
      (!fixture.date || m.date.slice(0, 10) === fixture.date.slice(0, 10))
  );
}

/** Mecz, do którego należy podpiąć protokół: najpierw taki, który nie ma jeszcze raportu. */
export function findMatchForReport(matches: MatchResult[], opponent: string): MatchResult | undefined {
  const candidates = matches.filter((m) => m.matchType === 'Mecz ligowy' && sameName(m.opponent, opponent));
  return candidates.find((m) => !m.reportId) ?? candidates[0];
}

/** Scala importowany terminarz z zapisanym: ten sam mecz jest aktualizowany, nowy dopisywany. */
export function mergeLeagueSchedule(
  current: VolleyStationScheduleMatch[],
  incoming: VolleyStationScheduleMatch[]
): VolleyStationScheduleMatch[] {
  const merged = [...current];
  for (const sm of incoming) {
    if (!sm?.homeTeam || !sm?.awayTeam) continue;
    const idx = merged.findIndex(
      (m) =>
        (sm.matchNumber && m.matchNumber === sm.matchNumber) ||
        (m.round === sm.round &&
          m.homeTeam.toLowerCase() === sm.homeTeam.toLowerCase() &&
          m.awayTeam.toLowerCase() === sm.awayTeam.toLowerCase())
    );
    if (idx >= 0) merged[idx] = { ...merged[idx], ...sm };
    else merged.push(sm);
  }
  return merged;
}
